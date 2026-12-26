"""FX proxy endpoint tests (CBU API mocked - no network)."""

from __future__ import annotations

import httpx
import pytest
from fastapi.testclient import TestClient

import app.fx as fx_module
from app.main import app
from app.supabase_admin import SupabaseAdminError
from app.users import Caller

client = TestClient(app)


class MockAsyncClient:
    """Substitute for httpx.AsyncClient returning a scripted payload."""

    payload: object = []
    error: Exception | None = None

    def __init__(self, *args: object, **kwargs: object) -> None: ...

    async def __aenter__(self) -> "MockAsyncClient":
        return self

    async def __aexit__(self, *args: object) -> None: ...

    async def get(self, url: str) -> httpx.Response:
        if MockAsyncClient.error:
            raise MockAsyncClient.error
        request = httpx.Request("GET", url)
        return httpx.Response(200, json=MockAsyncClient.payload, request=request)


@pytest.fixture(autouse=True)
def mock_httpx(monkeypatch: pytest.MonkeyPatch):
    MockAsyncClient.payload = []
    MockAsyncClient.error = None
    monkeypatch.setattr(fx_module.httpx, "AsyncClient", MockAsyncClient)


def test_fx_happy_path() -> None:
    MockAsyncClient.payload = [
        {"Ccy": "USD", "Rate": "12345.67", "Nominal": "1", "Date": "31.12.2025"}
    ]
    body = client.get("/fx", params={"ccy": "usd", "date": "2025-12-31"}).json()
    assert body == {
        "ccy": "USD",
        "date": "2025-12-31",
        "rate_to_uzs": 12345.67,
        "source": "cbu",
    }


def test_fx_respects_nominal() -> None:
    # Some currencies are quoted per 10/100 units.
    MockAsyncClient.payload = [{"Ccy": "JPY", "Rate": "800.50", "Nominal": "10"}]
    body = client.get("/fx", params={"ccy": "JPY", "date": "2025-12-31"}).json()
    assert body["rate_to_uzs"] == pytest.approx(80.05)


def test_fx_unknown_currency_404() -> None:
    MockAsyncClient.payload = []
    response = client.get("/fx", params={"ccy": "XXX", "date": "2025-12-31"})
    assert response.status_code == 404


def test_fx_cbu_down_502() -> None:
    MockAsyncClient.error = httpx.ConnectError("boom")
    response = client.get("/fx", params={"ccy": "USD", "date": "2025-12-31"})
    assert response.status_code == 502


def test_fx_validation() -> None:
    assert client.get("/fx", params={"ccy": "US", "date": "2025-12-31"}).status_code == 422
    assert client.get("/fx", params={"ccy": "USD", "date": "31.12.2025"}).status_code == 422


# -- storing (migration 0127) ------------------------------------------------


class FakeAdmin:
    KEY = "sb_secret_test"

    def __init__(self) -> None:
        self.calls: list[tuple[str, dict]] = []
        self.due = ["2026-12-26", "2026-12-20"]
        self.error: SupabaseAdminError | None = None

    def is_service_key(self, candidate: str) -> bool:
        return candidate == self.KEY

    async def rpc(self, function: str, args: dict) -> object:
        self.calls.append((function, args))
        if function == "fx_days_due":
            return self.due
        if self.error:
            raise self.error
        return 1


def day_payload(date: str) -> list[dict]:
    return [
        {"Ccy": "USD", "Rate": "12186.46", "Nominal": "1", "Date": date},
        {"Ccy": "VND", "Rate": "4.71", "Nominal": "10", "Date": date},
    ]


@pytest.fixture
def admin(monkeypatch: pytest.MonkeyPatch) -> FakeAdmin:
    fake = FakeAdmin()
    monkeypatch.setattr(fx_module, "_admin", lambda: fake)
    return fake


SCHEDULE = {"Authorization": f"Bearer {FakeAdmin.KEY}"}


def test_refresh_stores_every_day_due(admin: FakeAdmin) -> None:
    MockAsyncClient.payload = day_payload("19.12.2026")
    response = client.post("/fx/refresh", headers=SCHEDULE)
    assert response.json() == {"days": 2, "failed": 0, "remaining": 0}
    stored = [a for f, a in admin.calls if f == "record_cbu_rates"]
    assert {a["p_day"] for a in stored} == {"2026-12-26", "2026-12-20"}
    # A weekend is answered with the last rates: their own date is kept.
    assert {a["p_cbu_date"] for a in stored} == {"2026-12-19"}
    assert stored[0]["p_rates"][1] == {"ccy": "VND", "rate": "4.71", "nominal": "10.0"}


def test_refresh_reports_a_silent_central_bank(admin: FakeAdmin) -> None:
    MockAsyncClient.error = httpx.ConnectError("boom")
    assert client.post("/fx/refresh", headers=SCHEDULE).status_code == 502


def test_refresh_reports_a_refusing_database(admin: FakeAdmin) -> None:
    MockAsyncClient.payload = day_payload("19.12.2026")
    admin.error = SupabaseAdminError(400, "fx_rate_implausible: USD")
    assert client.post("/fx/refresh", headers=SCHEDULE).status_code == 502


@pytest.mark.parametrize("path", ["/fx/refresh", "/fx/day?date=2026-12-20"])
def test_storing_needs_a_caller(admin: FakeAdmin, path: str) -> None:
    assert client.post(path).status_code == 401
    assert admin.calls == []


@pytest.mark.parametrize(("roles", "status"), [({"client"}, 403), (set(), 403), ({"sales"}, 200)])
def test_storing_is_for_staff(
    admin: FakeAdmin, monkeypatch: pytest.MonkeyPatch, roles: set[str], status: int
) -> None:
    async def caller(authorization: str | None = None) -> Caller:
        return Caller(user_id="u", email=None, roles=roles)

    monkeypatch.setattr(fx_module, "get_caller", caller)
    MockAsyncClient.payload = day_payload("19.12.2026")
    response = client.post("/fx/day", params={"date": "2026-12-20"}, headers={"Authorization": "Bearer t"})
    assert response.status_code == status
    if status == 200:
        assert response.json()["rates_to_uzs"] == {"USD": 12186.46, "VND": pytest.approx(0.471)}


@pytest.mark.parametrize(
    "payload",
    [
        [],
        day_payload("21.12.2026"),  # later than the day asked for
        [*day_payload("19.12.2026"), *day_payload("18.12.2026")],
        [{"Ccy": "USD", "Rate": "x", "Nominal": "1", "Date": "19.12.2026"}],
    ],
)
def test_an_unexpected_answer_is_never_stored(admin: FakeAdmin, payload: list[dict]) -> None:
    MockAsyncClient.payload = payload
    response = client.post("/fx/day", params={"date": "2026-12-20"}, headers=SCHEDULE)
    assert response.status_code == 502
    assert admin.calls == []


def test_a_future_day_is_refused(admin: FakeAdmin) -> None:
    assert client.post("/fx/day", params={"date": "2199-01-01"}, headers=SCHEDULE).status_code == 422
