"""/rate: the browser names a statement, the database composes the figures and
stores the engine's answer (no network: the database is a scripted fake)."""

from __future__ import annotations

import copy
import datetime as dt

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

import app.rate as rate_module
from app.fx import DayRates
from app.main import app
from app.supabase_admin import SupabaseAdminError, SupabaseConfigError

client = TestClient(app)
STATEMENT = "00000000-0000-4000-8000-0000000000d1"
PERSON = "00000000-0000-4000-8000-0000000000a1"

INPUTS = {
    "buyer": {"name": "Buyer", "country_code": "AE", "age_years": 9.5},
    "currency": "USD",
    "unit": "thousands",
    "exchange_rate_usd": 1,
    "report_type": "statutory",
    "limit_facts": {"audited": False, "free_zone": True, "owners_known": False},
    "risk_context": {
        "sector_grade": "C",
        "country_category": 2,
        "country_classified": True,
        "country_source": "oecd",
        "adjustments": {"sector": {"C": {"notch": -1, "cap_grade": None}}, "country": {"2": {"notch": 0, "cap_grade": None}}},
    },
    "periods": [
        {
            "fiscal_year": 2025,
            "statement_kind": "annual",
            "balance_sheet": {
                "total_assets": 100_000, "total_non_current_assets": 30_000, "inventories": 20_000,
                "trade_receivables": 25_000, "cash_and_equivalents": 15_000, "total_current_assets": 70_000,
                "total_equity": 55_000, "long_term_borrowings": 10_000, "short_term_borrowings": 5_000,
                "trade_payables": 20_000, "total_current_liabilities": 35_000,
            },
            "income_statement": {
                "revenue": 200_000, "cost_of_sales": 150_000, "gross_profit": 50_000, "operating_profit": 18_000,
                "finance_costs": 1_500, "profit_before_tax": 16_500, "net_profit": 14_000,
            },
        }
    ],
}


class FakeAdmin:
    def __init__(self) -> None:
        self.asked: list[tuple[str, str, dict]] = []
        self.stored: list[tuple[str, dict]] = []
        self.answers: list[object] = [answer()]
        self.store_error: SupabaseAdminError | None = None

    async def rpc_as_caller(self, token: str, function: str, args: dict) -> object:
        self.asked.append((token, function, args))
        found = self.answers.pop(0) if len(self.answers) > 1 else self.answers[0]
        if isinstance(found, Exception):
            raise found
        return found

    async def rpc(self, function: str, args: dict) -> object:
        self.stored.append((function, args))
        if function == "record_engine_rating" and self.store_error:
            raise self.store_error
        return "row-1" if function == "record_engine_rating" else 1


def answer(**changes: object) -> dict:
    return {
        "person": PERSON, "inputs": copy.deepcopy(INPUTS), "fingerprint": "f1",
        "rate_missing": False, "day": "2025-12-31", **changes,
    }


@pytest.fixture
def db(monkeypatch: pytest.MonkeyPatch) -> FakeAdmin:
    fake = FakeAdmin()
    monkeypatch.setattr(rate_module, "SupabaseAdmin", lambda: fake)
    return fake


def ask(token: str | None = "tok", body: dict | None = None):
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    return client.post("/rate", json=body or {"statement_id": STATEMENT}, headers=headers)


def test_calculates_what_the_database_told_and_stores_it(db: FakeAdmin) -> None:
    response = ask()
    assert response.status_code == 200, response.text
    body = response.json()
    assert db.asked == [("tok", "rating_inputs", {"p_statement": STATEMENT})]
    [(function, sent)] = db.stored
    assert function == "record_engine_rating"
    assert (sent["p_statement"], sent["p_person"], sent["p_fingerprint"]) == (STATEMENT, PERSON, "f1")
    # What is stored is what is answered, and what the open endpoints compute.
    assert sent["p_rating"] == body["rating"] and sent["p_limit"] == body["limit"]
    assert body["assessment_id"] == "row-1"
    assert client.post("/rating", json=INPUTS).json() == body["rating"]
    again = client.post("/credit-limit", json={**INPUTS, "rating_score": body["rating"]["score"]})
    assert again.json() == body["limit"]
    assert body["rating"]["risk_context"]["sector_grade"] == "C"
    assert {r["code"] for r in body["limit"]["reductions"]} >= {"unaudited", "free_zone"}


def test_figures_sent_by_the_browser_are_ignored(db: FakeAdmin) -> None:
    plain = ask().json()
    forged = ask(body={"statement_id": STATEMENT, "inputs": {"currency": "EUR"}, "rating_score": 1, "person": "x"})
    assert forged.json() == plain
    assert db.stored[1][1]["p_person"] == PERSON


def test_no_score_is_answered_and_not_stored(db: FakeAdmin, monkeypatch: pytest.MonkeyPatch) -> None:
    real = rate_module.compute_rating
    monkeypatch.setattr(
        rate_module, "compute_rating", lambda p: real(p).model_copy(update={"score": None, "grade": None})
    )
    body = ask().json()
    assert body["assessment_id"] is None and body["limit"] is None and body["rating"]["score"] is None
    assert db.stored == []


def test_a_missing_rate_is_taken_from_the_central_bank_once(db: FakeAdmin, monkeypatch: pytest.MonkeyPatch) -> None:
    days: list[dt.date] = []

    async def fetched(day: dt.date) -> DayRates:
        days.append(day)
        return DayRates(day=day, cbu_date=day, rates=[{"ccy": "USD", "rate": "12000", "nominal": "1"}])

    monkeypatch.setattr(rate_module, "fetch_day", fetched)
    db.answers = [answer(rate_missing=True), answer()]
    assert ask().status_code == 200
    assert days == [dt.date(2025, 12, 31)]
    assert [f for f, _ in db.stored] == ["record_cbu_rates", "record_engine_rating"]


def test_without_a_rate_nothing_is_assumed(db: FakeAdmin, monkeypatch: pytest.MonkeyPatch) -> None:
    async def down(day: dt.date) -> DayRates:
        raise HTTPException(status_code=502, detail="CBU API unavailable")

    monkeypatch.setattr(rate_module, "fetch_day", down)
    db.answers = [answer(rate_missing=True)]
    response = ask()
    assert response.status_code == 409 and response.json()["detail"]["code"] == "rating_rate_missing"
    assert db.stored == []


@pytest.mark.parametrize(
    ("error", "status", "code"),
    [
        (SupabaseAdminError(401, "JWT expired"), 401, "no_session"),
        (SupabaseAdminError(403, "rating_not_allowed: ratings are calculated by credit analysis"), 403, "rating_not_allowed"),
        (SupabaseAdminError(403, "not permitted: staff only"), 403, "rating_not_allowed"),
        (SupabaseAdminError(400, "rating_statement_unknown: statement not found"), 409, "rating_statement_unknown"),
        (SupabaseAdminError(500, "secret inner text"), 502, "database_unavailable"),
    ],
)
def test_the_databases_refusals(db: FakeAdmin, error: SupabaseAdminError, status: int, code: str) -> None:
    db.answers = [error]
    response = ask()
    assert response.status_code == status and response.json()["detail"]["code"] == code
    assert "secret inner text" not in response.text
    assert db.stored == []


def test_figures_changed_meanwhile(db: FakeAdmin) -> None:
    db.store_error = SupabaseAdminError(400, "rating_inputs_changed: the figures changed during the calculation")
    response = ask()
    assert response.status_code == 409 and response.json()["detail"]["code"] == "rating_inputs_changed"


def test_nobody_without_a_token_and_not_without_a_database(db: FakeAdmin, monkeypatch: pytest.MonkeyPatch) -> None:
    assert ask(token=None).status_code == 401
    assert db.asked == []
    assert ask(body={"statement_id": "1; drop"}).status_code == 422

    def unset() -> None:
        raise SupabaseConfigError("SUPABASE_URL must be set")

    monkeypatch.setattr(rate_module, "SupabaseAdmin", unset)
    assert ask().status_code == 503
