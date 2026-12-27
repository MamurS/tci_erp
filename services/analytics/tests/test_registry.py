"""Registry connector tests (GLEIF and Companies House mocked — no network)."""

from __future__ import annotations

import logging

import httpx
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

import app.registry as registry
from app.main import app
from app.users import Caller

client = TestClient(app)

GLEIF_PAYLOAD = {
    "data": [
        {
            "id": "529900T8BM49AURSDO55",
            "attributes": {
                "lei": "529900T8BM49AURSDO55",
                "entity": {
                    "legalName": {"name": "Delcreda Trade GmbH"},
                    "legalAddress": {
                        "addressLines": ["Hauptstrasse 1"],
                        "city": "Berlin",
                        "postalCode": "10115",
                        "country": "DE",
                    },
                    "registeredAs": "HRB 12345",
                    "legalForm": {"id": "2HBR"},
                    "status": "ACTIVE",
                    "creationDate": "2004-06-01T00:00:00Z",
                },
            },
        },
        {"id": "no-name", "attributes": {"entity": {"legalName": {"name": ""}}}},
    ]
}

CH_PAYLOAD = {
    "items": [
        {
            "title": "DELCREDA UK LIMITED",
            "company_number": "01234567",
            "address_snippet": "1 King Street, London, EC2V 8AU",
            "company_status": "active",
            "company_type": "ltd",
            "date_of_creation": "1999-03-04",
        },
        {"title": "", "company_number": "x"},
    ]
}


class MockAsyncClient:
    payload: object = {}
    error: Exception | None = None
    calls: list[dict[str, object]] = []

    def __init__(self, *args: object, **kwargs: object) -> None: ...

    async def __aenter__(self) -> "MockAsyncClient":
        return self

    async def __aexit__(self, *args: object) -> None: ...

    status = 200

    async def post(self, url: str, **kwargs: object) -> httpx.Response:
        return await self.get(url, **kwargs)

    async def get(self, url: str, **kwargs: object) -> httpx.Response:
        MockAsyncClient.calls.append({"url": url, **kwargs})
        if MockAsyncClient.error:
            raise MockAsyncClient.error
        return httpx.Response(MockAsyncClient.status, json=MockAsyncClient.payload, request=httpx.Request("GET", url))


@pytest.fixture(autouse=True)
def mock_httpx(monkeypatch: pytest.MonkeyPatch):
    MockAsyncClient.payload = {}
    MockAsyncClient.error = None
    MockAsyncClient.calls = []
    MockAsyncClient.status = 200
    registry._cache.clear()
    monkeypatch.setattr(registry.httpx, "AsyncClient", MockAsyncClient)
    monkeypatch.delenv("COMPANIES_HOUSE_API_KEY", raising=False)


def test_sources_list_companies_house_only_when_configured(monkeypatch: pytest.MonkeyPatch) -> None:
    body = client.get("/registry/sources").json()
    assert body == [
        {"source": "gleif", "countries": None, "available": True},
        {"source": "companies_house", "countries": ["GB"], "available": False},
        {"source": "vies", "countries": registry.VIES_COUNTRIES, "available": True},
        {"source": "orginfo", "countries": ["UZ"], "available": False},
        {"source": "dadata", "countries": ["KZ", "RU"], "available": False},
    ]
    monkeypatch.setenv("COMPANIES_HOUSE_API_KEY", "k")
    assert client.get("/registry/sources").json()[1]["available"] is True


def test_gleif_record_is_normalised_and_nameless_rows_dropped() -> None:
    MockAsyncClient.payload = GLEIF_PAYLOAD
    body = client.get("/registry/search", params={"source": "gleif", "q": "Delcreda", "country": "de"}).json()
    assert body["source"] == "gleif"
    assert body["records"] == [
        {
            "source": "gleif",
            "source_id": "529900T8BM49AURSDO55",
            "name": "Delcreda Trade GmbH",
            "country_code": "DE",
            "registration_number": "HRB 12345",
            "address": "Hauptstrasse 1, 10115, Berlin",
            "legal_form": "2HBR",
            "status": "ACTIVE",
            "founded_date": "2004-06-01",
            "url": "https://search.gleif.org/#/record/529900T8BM49AURSDO55",
        }
    ]
    params = MockAsyncClient.calls[0]["params"]
    assert params["filter[fulltext]"] == "Delcreda"
    assert params["filter[entity.legalAddress.country]"] == "DE"


def test_companies_house_needs_its_key_and_sends_it_as_basic_auth(monkeypatch: pytest.MonkeyPatch) -> None:
    MockAsyncClient.payload = CH_PAYLOAD
    assert client.get("/registry/search", params={"source": "companies_house", "q": "Delcreda"}).status_code == 503

    monkeypatch.setenv("COMPANIES_HOUSE_API_KEY", "secret-key")
    body = client.get("/registry/search", params={"source": "companies_house", "q": "Delcreda"}).json()
    assert [r["registration_number"] for r in body["records"]] == ["01234567"]
    assert body["records"][0]["country_code"] == "GB"
    assert body["records"][0]["founded_date"] == "1999-03-04"
    assert MockAsyncClient.calls[-1]["auth"] == ("secret-key", "")


def test_upstream_failure_is_opaque_and_the_key_is_never_logged(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    monkeypatch.setenv("COMPANIES_HOUSE_API_KEY", "secret-key")
    MockAsyncClient.error = httpx.ConnectError("boom https://x?key=secret-key")
    with caplog.at_level(logging.WARNING):
        response = client.get("/registry/search", params={"source": "companies_house", "q": "Delcreda"})
    assert response.status_code == 502
    assert response.json() == {"detail": "Companies House unavailable"}
    assert "secret-key" not in caplog.text

    MockAsyncClient.error = httpx.ReadTimeout("slow")
    response = client.get("/registry/search", params={"source": "gleif", "q": "Delcreda"})
    assert response.status_code == 502
    assert response.json() == {"detail": "GLEIF unavailable"}


@pytest.mark.parametrize(
    "params",
    [
        {"source": "gleif", "q": "ab"},
        {"source": "gleif", "q": "x" * 121},
        {"source": "gleif", "q": "Delcreda", "country": "DEU"},
        {"source": "opencorporates", "q": "Delcreda"},
    ],
)
def test_bad_input_is_refused(params: dict[str, str]) -> None:
    assert client.get("/registry/search", params=params).status_code == 422
    assert MockAsyncClient.calls == []


VIES_PAYLOAD = {"isValid": True, "userError": "VALID", "name": "SA  SODIMAS", "address": "11 RUE AMPERE\n26600 PONT DE L ISERE"}


def test_vies_finds_a_company_by_its_vat_number() -> None:
    MockAsyncClient.payload = VIES_PAYLOAD
    body = client.get("/registry/search", params={"source": "vies", "q": "FR 40 303 265 045"}).json()
    record = body["records"][0]
    assert record["name"] == "SA SODIMAS"
    assert record["address"] == "11 RUE AMPERE, 26600 PONT DE L ISERE"
    assert record["source_id"] == "FR40303265045"
    # a VAT number is not the registration number
    assert record["registration_number"] is None
    assert MockAsyncClient.calls[0]["url"].endswith("/ms/FR/vat/40303265045")


def test_vies_takes_the_country_when_the_number_has_no_prefix_and_calls_greece_el() -> None:
    MockAsyncClient.payload = VIES_PAYLOAD
    assert client.get("/registry/search", params={"source": "vies", "q": "094019245", "country": "GR"}).status_code == 200
    assert MockAsyncClient.calls[0]["url"].endswith("/ms/EL/vat/094019245")


@pytest.mark.parametrize("params", [{"q": "Sodimas SA", "country": "FR"}, {"q": "301234567", "country": "UZ"}, {"q": "DE123456789"}, {"q": "../../x1", "country": "UZ"}])
def test_vies_refuses_what_is_not_a_vat_number(params: dict[str, str]) -> None:
    assert client.get("/registry/search", params={"source": "vies", **params}).status_code == 422
    assert MockAsyncClient.calls == []


def test_vies_tells_an_unknown_number_from_a_register_that_is_down() -> None:
    MockAsyncClient.payload = {"isValid": False, "userError": "INVALID", "name": "---", "address": "---"}
    assert client.get("/registry/search", params={"source": "vies", "q": "FR40303265044"}).json()["records"] == []
    MockAsyncClient.payload = {"isValid": False, "userError": "MS_UNAVAILABLE"}
    assert client.get("/registry/search", params={"source": "vies", "q": "FR40303265044"}).status_code == 502


ORGINFO_PAYLOAD = {
    "tin": 309341709,
    "name": {"uz": "NAMUNA MCHJ", "ru": "ООО НАМУНА", "en": None},
    "status": "active",
    "registered_at": "2022-01-14",
    "legal_form": {"code": "152", "name": {"uz": "MChJ"}},
    "address": "Toshkent",
    "founders": [],
    "orginfo_url": "https://orginfo.uz/organization/x",
}
RU_PAYLOAD = {
    "suggestions": [
        {
            "value": 'ООО "МОТОРИКА"',
            "data": {
                "inn": "7719402047",
                "opf": {"short": "ООО"},
                "state": {"status": "ACTIVE", "registration_date": 1423094400000},
                "address": {"value": "г Москва"},
            },
        }
    ]
}
KZ_PAYLOAD = {
    "suggestions": [
        {"value": "x", "data": {"bin": "140440031745", "name_ru": "ТОО Пример", "address_ru": "г. Алматы", "status": "ACTIVE", "registration_date": "2014-04-30"}}
    ]
}


@pytest.fixture
def staff(monkeypatch: pytest.MonkeyPatch):
    roles = {"information_manager"}

    async def caller(authorization: str | None) -> Caller:
        if not authorization:
            raise HTTPException(status_code=401, detail="missing bearer token")
        return Caller(user_id="u", email=None, roles=roles)

    monkeypatch.setattr(registry, "get_caller", caller)
    monkeypatch.setenv("ORGINFO_API_KEY", "secret-o")
    monkeypatch.setenv("DADATA_API_KEY", "secret-d")
    return roles


SIGNED_IN = {"Authorization": "Bearer t"}


def ask(source: str, q: str, country: str | None = None, headers: dict[str, str] | None = None) -> httpx.Response:
    params = {"source": source, "q": q, **({"country": country} if country else {})}
    return client.get("/registry/search", params=params, headers=SIGNED_IN if headers is None else headers)


@pytest.mark.parametrize("source", ["orginfo", "dadata"])
def test_a_paid_register_answers_signed_in_staff_only(staff: set[str], source: str) -> None:
    assert ask(source, "309341709", headers={}).status_code == 401
    staff.clear()
    staff.add("client")
    assert ask(source, "309341709").status_code == 403
    assert MockAsyncClient.calls == []


def test_an_uzbek_company_by_its_tax_number_is_paid_for_once(staff: set[str]) -> None:
    MockAsyncClient.payload = ORGINFO_PAYLOAD
    record = ask("orginfo", "309 341 709").json()["records"][0]
    assert (record["name"], record["registration_number"], record["legal_form"], record["founded_date"]) == (
        "NAMUNA MCHJ", "309341709", "MChJ", "2022-01-14",
    )
    assert ask("orginfo", "309341709").json()["records"] == [record]
    assert len(MockAsyncClient.calls) == 1
    assert ask("orginfo", "30934170").status_code == 422


def test_not_found_is_an_answer_and_an_empty_balance_is_not(staff: set[str], caplog: pytest.LogCaptureFixture) -> None:
    MockAsyncClient.status = 404
    assert ask("orginfo", "309341709").json()["records"] == []
    MockAsyncClient.status = 402
    with caplog.at_level(logging.WARNING):
        response = ask("orginfo", "309341709")
    assert response.status_code == 502
    assert "402" in caplog.text
    assert "secret-o" not in caplog.text + response.text


def test_kazakhstan_and_russia_by_number(staff: set[str]) -> None:
    MockAsyncClient.payload = KZ_PAYLOAD
    kz = ask("dadata", "140440031745", "KZ").json()["records"][0]
    assert (kz["name"], kz["registration_number"], kz["country_code"], kz["founded_date"]) == ("ТОО Пример", "140440031745", "KZ", "2014-04-30")
    assert MockAsyncClient.calls[0]["url"].endswith("/party_kz")
    MockAsyncClient.payload = RU_PAYLOAD
    ru = ask("dadata", "7719402047", "RU").json()["records"][0]
    assert (ru["registration_number"], ru["legal_form"], ru["founded_date"]) == ("7719402047", "ООО", "2015-02-05")
    assert MockAsyncClient.calls[1]["url"].endswith("/party")
    assert ask("dadata", "301234567", "UZ").status_code == 422


def test_without_a_key_a_paid_register_is_off(staff: set[str], monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("ORGINFO_API_KEY")
    assert ask("orginfo", "309341709").status_code == 503
