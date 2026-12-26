"""FX rate proxy for the Central Bank of Uzbekistan open JSON API.

A single (currency, date) lookup, stored nowhere:

    GET /fx?ccy=USD&date=2025-12-31
    -> {"ccy": "USD", "date": "2025-12-31", "rate_to_uzs": 12345.67}

CBU convention: Rate = UZS per 1 unit of the currency (per their published
nominal).

Storing (migration 0127). tci.fx_rates is written with the service key only:

    POST /fx/refresh          every day still due, the newest first; called by
                              the Worker's schedule and by «Обновить сейчас»
    POST /fx/day?date=…       one day, for a statement converted at its date

Both need the service key itself (the schedule) or the token of a staff member.
"""

from __future__ import annotations

import asyncio
import datetime as dt
import logging
import time
from typing import Annotated, Any

import httpx
from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel

from app.hardening import throttle_compute
from app.supabase_admin import SupabaseAdmin, SupabaseAdminError, SupabaseConfigError
from app.users import get_caller

logger = logging.getLogger(__name__)
router = APIRouter(dependencies=[Depends(throttle_compute)])

CBU_URL = "https://cbu.uz/ru/arkhiv-kursov-valyut/json/{ccy}/{date}/"

#: One refresh asks for at most this many days and stops well inside the
#: request deadline (30 s); the rest waits for the next run.
MAX_DAYS = 60
BUDGET_SECONDS = 18.0
#: Requests to cbu.uz at a time. It is a public site, not our API.
PARALLEL = 4


class FxResponse(BaseModel):
    ccy: str
    date: str
    rate_to_uzs: float
    source: str = "cbu"


class DayRates(BaseModel):
    """One day as the Central Bank publishes it."""

    day: dt.date
    cbu_date: dt.date
    rates: list[dict[str, str]]


class DayResponse(BaseModel):
    day: str
    cbu_date: str
    rates_to_uzs: dict[str, float]


class RefreshResponse(BaseModel):
    days: int
    failed: int
    remaining: int


def _number(value: object) -> float:
    return float(str(value).replace(",", "."))


async def _fetch(url: str) -> list[dict[str, Any]]:
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.get(url)
            response.raise_for_status()
            payload = response.json()
    except (httpx.HTTPError, ValueError) as exc:
        # The upstream error text names the URL we called and can carry its
        # response body. That belongs in the log, not in a public response.
        logger.warning("CBU request failed %s: %s", url, exc)
        raise HTTPException(status_code=502, detail="CBU API unavailable") from exc
    return payload if isinstance(payload, list) else []


def parse_day(day: dt.date, payload: list[dict[str, Any]]) -> DayRates:
    """The Central Bank answers a weekend with the last rates and their own
    date; every line must carry the same one, no later than the day asked."""
    try:
        dates = {dt.datetime.strptime(str(e["Date"]), "%d.%m.%Y").date() for e in payload}
        rates = [
            {
                "ccy": str(e["Ccy"]).upper(),
                "rate": str(_number(e["Rate"])),
                "nominal": str(_number(e.get("Nominal", "1"))),
            }
            for e in payload
        ]
    except (KeyError, TypeError, ValueError) as exc:
        raise HTTPException(status_code=502, detail="unexpected CBU payload") from exc
    if len(dates) != 1 or (cbu_date := dates.pop()) > day:
        raise HTTPException(status_code=502, detail="unexpected CBU payload")
    return DayRates(day=day, cbu_date=cbu_date, rates=rates)


async def fetch_day(day: dt.date) -> DayRates:
    return parse_day(day, await _fetch(CBU_URL.format(ccy="all", date=day.isoformat())))


@router.get("/fx", response_model=FxResponse)
async def get_fx(ccy: str, date: str) -> FxResponse:
    ccy = ccy.upper().strip()
    if len(ccy) != 3 or not ccy.isalpha():
        raise HTTPException(status_code=422, detail="ccy must be a 3-letter code")
    try:
        parsed = dt.date.fromisoformat(date)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="date must be YYYY-MM-DD") from exc

    payload = await _fetch(CBU_URL.format(ccy=ccy, date=parsed.isoformat()))
    if not payload:
        raise HTTPException(status_code=404, detail=f"no CBU rate for {ccy} on {date}")
    try:
        rate = _number(payload[0]["Rate"])
        nominal = _number(payload[0].get("Nominal", "1"))
    except (KeyError, ValueError) as exc:
        raise HTTPException(status_code=502, detail="unexpected CBU payload") from exc
    if rate <= 0 or nominal <= 0:
        raise HTTPException(status_code=404, detail=f"no CBU rate for {ccy} on {date}")
    return FxResponse(ccy=ccy, date=parsed.isoformat(), rate_to_uzs=rate / nominal)


# ---------------------------------------------------------------------------
# Storing
# ---------------------------------------------------------------------------


def _admin() -> SupabaseAdmin:
    try:
        return SupabaseAdmin()
    except SupabaseConfigError as exc:
        raise HTTPException(status_code=503, detail="rates feed is not configured") from exc


async def feed_client(
    authorization: Annotated[str | None, Header()] = None,
) -> SupabaseAdmin:
    """Who may make us store rates: our own schedule, which presents the
    service key, or a signed-in staff member. What is stored is the Central
    Bank's answer either way; a caller chooses only the day."""
    admin = _admin()
    scheme, _, token = (authorization or "").partition(" ")
    if scheme.lower() == "bearer" and token.strip() and admin.is_service_key(token.strip()):
        return admin
    caller = await get_caller(authorization)
    if not caller.roles - {"client"}:
        raise HTTPException(status_code=403, detail={"code": "staff_only", "message": "staff only"})
    return admin


FeedDep = Annotated[SupabaseAdmin, Depends(feed_client)]


async def _store(admin: SupabaseAdmin, day: DayRates) -> None:
    await admin.rpc(
        "record_cbu_rates",
        {"p_day": day.day.isoformat(), "p_cbu_date": day.cbu_date.isoformat(), "p_rates": day.rates},
    )


@router.post("/fx/refresh", response_model=RefreshResponse)
async def refresh(admin: FeedDep) -> RefreshResponse:
    started = time.monotonic()
    try:
        due = [dt.date.fromisoformat(str(d)) for d in await admin.rpc("fx_days_due", {"p_limit": MAX_DAYS})]
    except SupabaseAdminError as exc:
        logger.error("fx feed: days due failed: %s", exc.detail)
        raise HTTPException(status_code=502, detail="database unavailable") from exc

    gate = asyncio.Semaphore(PARALLEL)

    async def one(day: dt.date) -> str:
        async with gate:
            if time.monotonic() - started > BUDGET_SECONDS:
                return "later"
            try:
                await _store(admin, await fetch_day(day))
            except (HTTPException, SupabaseAdminError, httpx.HTTPError) as exc:
                logger.warning("fx feed: %s not stored: %s", day, exc.detail if hasattr(exc, "detail") else exc)
                return "failed"
            return "stored"

    results = await asyncio.gather(*(one(day) for day in due))
    stored, failed = results.count("stored"), results.count("failed")
    logger.info("fx feed: %d day(s) stored, %d failed, %d later", stored, failed, results.count("later"))
    # Nothing stored is a failure for whoever watches the schedule.
    if due and stored == 0:
        raise HTTPException(status_code=502, detail="CBU API unavailable")
    return RefreshResponse(days=stored, failed=failed, remaining=results.count("later"))


@router.post("/fx/day", response_model=DayResponse)
async def store_day(date: dt.date, admin: FeedDep) -> DayResponse:
    if date > dt.datetime.now(dt.timezone(dt.timedelta(hours=5))).date():
        raise HTTPException(status_code=422, detail="date is in the future")
    day = await fetch_day(date)
    try:
        await _store(admin, day)
    except SupabaseAdminError as exc:
        logger.error("fx feed: %s not stored: %s", date, exc.detail)
        raise HTTPException(status_code=502, detail="rates not stored") from exc
    return DayResponse(
        day=day.day.isoformat(),
        cbu_date=day.cbu_date.isoformat(),
        rates_to_uzs={r["ccy"]: float(r["rate"]) / float(r["nominal"]) for r in day.rates if float(r["nominal"]) > 0},
    )
