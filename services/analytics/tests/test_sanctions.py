"""The daily sanctions feed (publishers and database faked - no network)."""

from __future__ import annotations

import asyncio
import datetime as dt
import json
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

import app.sanctions as feed
from app.main import app
from app.sanctions_lists import (
    ListFormatError,
    batches,
    parse_eu,
    parse_ofac_sdn,
    parse_un,
    parse_uk,
    published_on,
)
from app.supabase_admin import SupabaseAdminError
from app.users import Caller

client = TestClient(app)
GOLDEN = json.loads((Path(__file__).parent / "golden" / "sanctions_lists.json").read_text(encoding="utf-8"))
PARSERS = {"ofac_sdn": parse_ofac_sdn, "un": parse_un, "eu": parse_eu, "uk": parse_uk}


@pytest.mark.parametrize("key", list(PARSERS))
def test_reads_a_list_as_the_import_screen_does(key: str) -> None:
    case = GOLDEN[key]
    parsed = PARSERS[key](*case["files"])
    assert parsed.published_at == case["published_at"]
    assert parsed.entries == case["entries"]


@pytest.mark.parametrize("key", ["un", "eu", "uk"])
def test_refuses_what_is_not_the_list(key: str) -> None:
    with pytest.raises(ListFormatError):
        PARSERS[key]("<html>Service unavailable</html>")


def test_the_date_is_the_files_own_and_never_later_than_today() -> None:
    today = dt.date(2026, 12, 29)
    assert published_on("2026-12-20", "Mon, 28 Dec 2026 10:00:00 GMT", today) == dt.date(2026, 12, 20)
    assert published_on(None, "Mon, 28 Dec 2026 10:00:00 GMT", today) == dt.date(2026, 12, 28)
    assert published_on("2027-01-05", None, today) == today
    assert published_on(None, None, today) is None


def test_batches_keep_every_party() -> None:
    entries = [{"ref": str(i)} for i in range(1203)]
    parts = list(batches(entries))
    assert [len(p) for p in parts] == [500, 500, 203]
    assert [e for p in parts for e in p] == entries


class FakeAdmin:
    KEY = "sb_secret_test"

    def __init__(self) -> None:
        self.calls: list[tuple[str, dict]] = []
        self.refuse: dict[str, str] = {}
        self.list = ""

    def is_service_key(self, candidate: str) -> bool:
        return candidate == self.KEY

    async def rpc(self, function: str, args: dict, timeout: float = 15.0) -> object:
        self.calls.append((function, args))
        if function == "begin_sanctions_list_import":
            self.list = args["p_list"]
            if code := self.refuse.get(f"begin:{self.list}"):
                raise SupabaseAdminError(400, code)
            return f"import-{self.list}"
        if function == "finish_sanctions_list_import" and (code := self.refuse.get(f"finish:{self.list}")):
            raise SupabaseAdminError(400, code)
        if function == "rescreen_sanctions_due":
            n = sum(1 for f, _ in self.calls if f == function)
            return {"screened": 50 if n == 1 else 7, "remaining": 7 if n == 1 else 0}
        return None

    def checks(self) -> dict[str, str]:
        return {a["p_list"]: a["p_outcome"] for f, a in self.calls if f == "record_sanctions_list_check"}


@pytest.fixture
def published(monkeypatch: pytest.MonkeyPatch) -> dict[str, bytes | Exception]:
    """What each address answers."""
    answers: dict[str, bytes | Exception] = {
        url: text.encode()
        for source in feed.SOURCES
        for url, text in zip(source.urls, GOLDEN[source.key]["files"], strict=True)
    }

    async def download(url: str) -> tuple[bytes, str | None]:
        answer = answers[url]
        if isinstance(answer, Exception):
            raise answer
        return answer, "Mon, 28 Dec 2026 10:00:00 GMT"

    monkeypatch.setattr(feed, "download", download)
    return answers


def run(admin: FakeAdmin) -> feed.RunState:
    state = feed.RunState(running=True)
    asyncio.run(feed.run(admin, state))  # type: ignore[arg-type]
    return state


def test_imports_every_list_and_screens(published: dict) -> None:
    admin = FakeAdmin()
    state = run(admin)
    assert not state.running
    assert state.lists == dict.fromkeys(["ofac_sdn", "un", "eu", "uk"], "imported") == admin.checks()
    assert state.screened == 57
    # The service never says «yes, it really shrank».
    assert all("p_confirm_shrink" not in a for f, a in admin.calls if f == "finish_sanctions_list_import")


def test_one_publisher_down_stops_nothing_else(published: dict) -> None:
    un = feed.SOURCES[1].urls[0]
    published[un] = httpx.ConnectError("boom")
    admin = FakeAdmin()
    admin.refuse = {
        "begin:ofac_sdn": "sanctions_list_same: unchanged",
        "begin:eu": "sanctions_list_older: 2026-10-23",
        "finish:uk": "sanctions_list_shrunk: 3 of 6000",
    }
    state = run(admin)
    assert state.lists == {"ofac_sdn": "unchanged", "un": "failed", "eu": "unchanged", "uk": "shrunk"}
    assert admin.checks() == state.lists
    assert state.screened == 57


def test_an_unknown_refusal_is_a_failure(published: dict) -> None:
    admin = FakeAdmin()
    admin.refuse = {"begin:un": "permission denied"}
    assert run(admin).lists["un"] == "failed"


@pytest.fixture
def endpoint(monkeypatch: pytest.MonkeyPatch) -> list[str]:
    started: list[str] = []

    async def fake_run(admin: object, state: feed.RunState) -> None:
        started.append("run")

    monkeypatch.setattr(feed, "SupabaseAdmin", FakeAdmin)
    monkeypatch.setattr(feed, "run", fake_run)
    monkeypatch.setattr(feed, "_state", feed.RunState())
    return started


def test_a_second_start_joins_the_first(endpoint: list[str]) -> None:
    headers = {"Authorization": f"Bearer {FakeAdmin.KEY}"}
    first = client.post("/sanctions/run", headers=headers)
    assert first.status_code == 202 and first.json()["running"] is True
    assert client.post("/sanctions/run", headers=headers).json() == first.json()
    assert client.get("/sanctions/run", headers=headers).json() == first.json()
    assert len(endpoint) <= 1


@pytest.mark.parametrize(
    ("roles", "status"), [({"sales"}, 403), ({"client"}, 403), ({"credit_analyst"}, 202), ({"admin"}, 202)]
)
def test_only_those_who_import_by_hand_may_start_it(
    endpoint: list[str], monkeypatch: pytest.MonkeyPatch, roles: set[str], status: int
) -> None:
    async def caller(authorization: str | None = None) -> Caller:
        return Caller(user_id="u", email=None, roles=roles)

    monkeypatch.setattr(feed, "get_caller", caller)
    assert client.post("/sanctions/run", headers={"Authorization": "Bearer t"}).status_code == status


def test_needs_a_caller(endpoint: list[str]) -> None:
    assert client.post("/sanctions/run").status_code == 401
    assert client.get("/sanctions/run").status_code == 401
    assert endpoint == []
