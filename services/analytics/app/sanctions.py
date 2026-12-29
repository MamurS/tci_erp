"""The official sanctions lists, brought in every day (migration 0153).

    POST /sanctions/run   start a run, or join the one under way (202)
    GET  /sanctions/run   how it is going

Called by the Worker's schedule with the service key, or by a credit analyst or
administrator («Update now»). A run takes minutes, longer than a request may, so
it works in the background and the caller asks how it went; the asking also
keeps the container awake.

What is imported is what the publishers' own addresses answer: a caller chooses
nothing. The service never confirms a list that shrank; the database refuses it
that right, and the list in use stays.
"""

from __future__ import annotations

import asyncio
import datetime as dt
import hashlib
import logging
from collections.abc import Callable
from dataclasses import dataclass
from typing import Annotated

import httpx
from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel

from app.sanctions_lists import (
    ParsedList,
    batches,
    parse_eu,
    parse_ofac_sdn,
    parse_uk,
    parse_un,
    published_on,
)
from app.supabase_admin import SupabaseAdmin, SupabaseAdminError, SupabaseConfigError
from app.users import get_caller

logger = logging.getLogger(__name__)
router = APIRouter()

TASHKENT = dt.timezone(dt.timedelta(hours=5))
#: Names nobody: publishers see only that a program reads the list.
USER_AGENT = "Mozilla/5.0 (compatible; sanctions-list-reader/1.0)"
MAX_BYTES = 120_000_000
TRIES = 3
RETRY_SECONDS = 5.0
#: The largest list is 20 000 parties; closing it compares every one.
IMPORT_TIMEOUT = 120.0
#: Companies screened per call, and calls per run; a rest waits for tomorrow
#: or for whoever opens the Agenda (refresh_agenda screens too).
SCREEN_BATCH = 50
SCREEN_CALLS = 200


@dataclass(frozen=True)
class Source:
    key: str
    file_name: str
    urls: tuple[str, ...]
    parse: Callable[..., ParsedList]


_OFAC = "https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/"
SOURCES = (
    Source("ofac_sdn", "sdn.csv", (_OFAC + "SDN.CSV", _OFAC + "ALT.CSV"), parse_ofac_sdn),
    Source("un", "consolidated.xml", ("https://scsanctions.un.org/resources/xml/en/consolidated.xml",), parse_un),
    Source(
        "eu",
        "csvFullSanctionsList_1_1.csv",
        # The token is the publisher's own, printed on its public page.
        ("https://webgate.ec.europa.eu/fsd/fsf/public/files/csvFullSanctionsList_1_1/content?token=dG9rZW4tMjAxNw",),  # gitleaks:allow
        parse_eu,
    ),
    Source("uk", "UK-Sanctions-List.csv", ("https://sanctionslist.fcdo.gov.uk/docs/UK-Sanctions-List.csv",), parse_uk),
)


class RunState(BaseModel):
    running: bool = False
    started_at: str | None = None
    #: per list: imported | unchanged | shrunk | failed
    lists: dict[str, str] = {}
    screened: int = 0


_state = RunState()
_task: asyncio.Task[None] | None = None


async def download(url: str) -> tuple[bytes, str | None]:
    """The file and when its publisher last changed it."""
    for attempt in range(1, TRIES + 1):
        try:
            async with httpx.AsyncClient(
                timeout=httpx.Timeout(60.0, connect=20.0), follow_redirects=True, headers={"User-Agent": USER_AGENT}
            ) as client, client.stream("GET", url) as response:
                response.raise_for_status()
                body = bytearray()
                async for chunk in response.aiter_bytes():
                    body += chunk
                    if len(body) > MAX_BYTES:
                        raise ValueError("the file is larger than any list")
                return bytes(body), response.headers.get("last-modified")
        except httpx.HTTPError:
            if attempt == TRIES:
                raise
            await asyncio.sleep(RETRY_SECONDS * attempt)
    raise AssertionError("unreachable")


#: How the database refuses a file that changes nothing (0091).
_REFUSALS = {
    "sanctions_list_same": "unchanged",
    "sanctions_list_older": "unchanged",
    "sanctions_list_shrunk": "shrunk",
}


async def import_list(admin: SupabaseAdmin, source: Source) -> str:
    files = [await download(url) for url in source.urls]
    digest = hashlib.sha256(b"\n".join(body for body, _ in files)).hexdigest()
    texts = [body.decode("utf-8", "replace") for body, _ in files]
    parsed = await asyncio.to_thread(source.parse, *texts)
    published = published_on(parsed.published_at, files[0][1], dt.datetime.now(TASHKENT).date())
    if published is None:
        raise ValueError("the file has no date")
    try:
        import_id = await admin.rpc(
            "begin_sanctions_list_import",
            {
                "p_list": source.key,
                "p_list_name": None,
                "p_published_at": published.isoformat(),
                "p_file_name": source.file_name,
                "p_sha256": digest,
            },
        )
        for part in batches(parsed.entries):
            await admin.rpc("add_sanctions_list_entries", {"p_import": import_id, "p_rows": part}, IMPORT_TIMEOUT)
        await admin.rpc("finish_sanctions_list_import", {"p_import": import_id}, IMPORT_TIMEOUT)
    except SupabaseAdminError as exc:
        outcome = next((o for code, o in _REFUSALS.items() if code in exc.detail), None)
        if outcome is None:
            raise
        return outcome
    return "imported"


async def _screen(admin: SupabaseAdmin) -> int:
    total = 0
    for _ in range(SCREEN_CALLS):
        answer = await admin.rpc("rescreen_sanctions_due", {"p_limit": SCREEN_BATCH}, IMPORT_TIMEOUT)
        screened = int((answer or {}).get("screened") or 0)
        total += screened
        if screened == 0 or not int((answer or {}).get("remaining") or 0):
            break
    return total


async def run(admin: SupabaseAdmin, state: RunState) -> None:
    """One list failing stops neither the others nor the screening."""
    try:
        for source in SOURCES:
            try:
                outcome = await import_list(admin, source)
            except Exception as exc:  # noqa: BLE001 - whatever a publisher sends
                logger.error("sanctions feed: %s failed: %s", source.key, exc)
                outcome = "failed"
            state.lists[source.key] = outcome
            try:
                await admin.rpc("record_sanctions_list_check", {"p_list": source.key, "p_outcome": outcome})
            except (SupabaseAdminError, httpx.HTTPError) as exc:
                logger.error("sanctions feed: check of %s not recorded: %s", source.key, exc)
        try:
            state.screened = await _screen(admin)
        except (SupabaseAdminError, httpx.HTTPError) as exc:
            logger.error("sanctions feed: screening failed: %s", exc)
        logger.info("sanctions feed: %s, %d companies screened", state.lists, state.screened)
    finally:
        state.running = False


async def feed_client(authorization: Annotated[str | None, Header()] = None) -> SupabaseAdmin:
    """Our own schedule, which presents the service key, or whoever may import a
    list by hand."""
    try:
        admin = SupabaseAdmin()
    except SupabaseConfigError as exc:
        raise HTTPException(status_code=503, detail="sanctions feed is not configured") from exc
    scheme, _, token = (authorization or "").partition(" ")
    if scheme.lower() == "bearer" and token.strip() and admin.is_service_key(token.strip()):
        return admin
    caller = await get_caller(authorization)
    if not caller.roles & {"admin", "credit_analyst"}:
        raise HTTPException(
            status_code=403, detail={"code": "sanctions_import_only", "message": "credit analysts and admin only"}
        )
    return admin


FeedDep = Annotated[SupabaseAdmin, Depends(feed_client)]


@router.post("/sanctions/run", response_model=RunState, status_code=202)
async def start(admin: FeedDep) -> RunState:
    global _state, _task
    if not _state.running:
        _state = RunState(running=True, started_at=dt.datetime.now(dt.UTC).isoformat())
        _task = asyncio.create_task(run(admin, _state))
    return _state


@router.get("/sanctions/run", response_model=RunState)
async def progress(_admin: FeedDep) -> RunState:
    return _state
