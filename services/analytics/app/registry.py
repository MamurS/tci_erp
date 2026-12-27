"""Official company registries, behind one search interface.

An information manager asked to register a company first looks it up in an
official source. Each source is a CONNECTOR that turns its own payload into
the same record, so the screen never knows which registry answered:

    GET /registry/sources
    -> [{"source": "gleif", "countries": null, "available": true}, ...]

    GET /registry/search?source=gleif&q=Delcreda&country=UZ
    -> {"source": "gleif", "records": [RegistryRecord, ...]}

Sources today:

* ``gleif``            — the Global LEI Index (api.gleif.org). Free, no key,
  worldwide: the legal name, registered address, registration number with
  the issuing register, legal form and LEI status. Covers companies that
  hold an LEI, which is most banks, larger traders and exporters.
* ``companies_house``  — the UK register (api.company-information.service.
  gov.uk). Free with a key, set as COMPANIES_HOUSE_API_KEY; without it the
  source is listed as unavailable rather than failing at search time.

* ``vies``             — the EU's VAT register (ec.europa.eu). Free, no key.
  Looked up by VAT NUMBER, not by name, and only in the member states that
  publish the name behind it: Germany and Spain answer «valid» without one.
  A VAT number is not the registration number, so that field stays empty.

* ``orginfo``          — Uzbek companies by STIR (developers.orginfo.uz): a
  commercial service over the open government registers. Paid per card found;
  the key comes with a contract (ORGINFO_API_KEY).
* ``dadata``           — Kazakhstan by BIN, Russia by INN (dadata.ru), with
  the account's key (DADATA_API_KEY).

The last two are looked up by number, listed as unavailable without a key, and
answer SIGNED-IN STAFF only: each lookup is paid for or counted against us, so
an open address would let anybody spend it. What was found is remembered for a
day, since the same card asked twice is charged twice.
A record is a SUGGESTION: the information manager confirms it in the
company form, which runs the registry's duplicate check as usual.

Upstream errors are logged, never returned (the same rule as /fx), and the
key is never logged.
"""

from __future__ import annotations

import logging
import os
import re
import time
from datetime import UTC, datetime
from typing import Annotated, Literal

import httpx
from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel

from app.hardening import throttle_compute
from app.users import get_caller

logger = logging.getLogger(__name__)
router = APIRouter(dependencies=[Depends(throttle_compute)])

GLEIF_URL = "https://api.gleif.org/api/v1/lei-records"
COMPANIES_HOUSE_URL = "https://api.company-information.service.gov.uk/search/companies"
VIES_URL = "https://ec.europa.eu/taxation_customs/vies/rest-api/ms/{state}/vat/{number}"
#: ISO codes; VIES itself calls Greece «EL». Without DE and ES (see above).
VIES_COUNTRIES = [
    "AT", "BE", "BG", "CY", "CZ", "DK", "EE", "FI", "FR", "GR", "HR", "HU", "IE",
    "IT", "LT", "LU", "LV", "MT", "NL", "PL", "PT", "RO", "SE", "SI", "SK",
]
ORGINFO_URL = "https://developers.orginfo.uz/v1/organizations/{tin}"
DADATA_URL = "https://suggestions.dadata.ru/suggestions/api/4_1/rs/findById/{register}"
#: DaData's register and the length of a company's number in it.
DADATA_REGISTERS = {"KZ": ("party_kz", (12,)), "RU": ("party", (10, 12))}
#: Looked up with our own account: signed-in staff only.
STAFF_ONLY = {"orginfo", "dadata"}
CACHE_SECONDS = 24 * 3600
CACHE_SIZE = 500
TIMEOUT = 10.0
MAX_RESULTS = 10

Source = Literal["gleif", "companies_house", "vies", "orginfo", "dadata"]


class RegistryRecord(BaseModel):
    source: Source
    source_id: str
    name: str
    country_code: str | None
    registration_number: str | None
    address: str | None
    legal_form: str | None
    status: str | None
    founded_date: str | None
    url: str | None


class RegistrySearch(BaseModel):
    source: Source
    records: list[RegistryRecord]


class SourceInfo(BaseModel):
    source: Source
    # None = worldwide
    countries: list[str] | None
    available: bool


def _companies_house_key() -> str:
    return os.environ.get("COMPANIES_HOUSE_API_KEY", "").strip()


def _orginfo_key() -> str:
    return os.environ.get("ORGINFO_API_KEY", "").strip()


def _dadata_key() -> str:
    return os.environ.get("DADATA_API_KEY", "").strip()


@router.get("/registry/sources", response_model=list[SourceInfo])
async def list_sources() -> list[SourceInfo]:
    return [
        SourceInfo(source="gleif", countries=None, available=True),
        SourceInfo(source="companies_house", countries=["GB"], available=bool(_companies_house_key())),
        SourceInfo(source="vies", countries=VIES_COUNTRIES, available=True),
        SourceInfo(source="orginfo", countries=["UZ"], available=bool(_orginfo_key())),
        SourceInfo(source="dadata", countries=list(DADATA_REGISTERS), available=bool(_dadata_key())),
    ]


def _clean_query(q: str) -> str:
    q = " ".join(q.split())
    if len(q) < 3:
        raise HTTPException(status_code=422, detail="the search needs at least 3 characters")
    if len(q) > 120:
        raise HTTPException(status_code=422, detail="the search is too long")
    return q


def _clean_country(country: str | None) -> str | None:
    if country is None or country == "":
        return None
    country = country.strip().upper()
    if len(country) != 2 or not country.isalpha():
        raise HTTPException(status_code=422, detail="country must be a 2-letter code")
    return country


@router.get("/registry/search", response_model=RegistrySearch)
async def search(
    source: Source,
    q: str,
    country: str | None = None,
    authorization: Annotated[str | None, Header()] = None,
) -> RegistrySearch:
    query = _clean_query(q)
    iso = _clean_country(country)
    if source in STAFF_ONLY:
        caller = await get_caller(authorization)
        if not caller.roles - {"client"}:
            raise HTTPException(status_code=403, detail="staff only")
        records = await _staff_lookup(source, query, iso)
    elif source == "gleif":
        records = await _search_gleif(query, iso)
    elif source == "vies":
        records = await _search_vies(query, iso)
    else:
        records = await _search_companies_house(query)
    return RegistrySearch(source=source, records=records[:MAX_RESULTS])


# ---------------------------------------------------------------------------
# GLEIF
# ---------------------------------------------------------------------------


async def _search_gleif(query: str, country: str | None) -> list[RegistryRecord]:
    params: dict[str, str] = {"filter[fulltext]": query, "page[size]": str(MAX_RESULTS)}
    if country:
        params["filter[entity.legalAddress.country]"] = country
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            response = await client.get(
                GLEIF_URL, params=params, headers={"Accept": "application/vnd.api+json"}
            )
            response.raise_for_status()
            payload = response.json()
    except httpx.HTTPError as exc:
        logger.warning("GLEIF search failed: %s", exc)
        raise HTTPException(status_code=502, detail="GLEIF unavailable") from exc
    return [r for r in (gleif_record(item) for item in _items(payload, "data")) if r]


def gleif_record(item: object) -> RegistryRecord | None:
    """One GLEIF lei-record → RegistryRecord; None when it lacks a name."""
    if not isinstance(item, dict):
        return None
    attributes = item.get("attributes") or {}
    entity = attributes.get("entity") or {}
    name = ((entity.get("legalName") or {}).get("name") or "").strip()
    if not name:
        return None
    address = entity.get("legalAddress") or {}
    registered = entity.get("registeredAs")
    lei = str(attributes.get("lei") or item.get("id") or "")
    return RegistryRecord(
        source="gleif",
        source_id=lei,
        name=name,
        country_code=(address.get("country") or None),
        registration_number=(str(registered).strip() or None) if registered else None,
        address=_join_address(
            [*(address.get("addressLines") or []), address.get("postalCode"), address.get("city")]
        ),
        legal_form=((entity.get("legalForm") or {}).get("other") or (entity.get("legalForm") or {}).get("id")),
        status=entity.get("status"),
        founded_date=_date_only(entity.get("creationDate")),
        url=f"https://search.gleif.org/#/record/{lei}" if lei else None,
    )


# ---------------------------------------------------------------------------
# Companies House
# ---------------------------------------------------------------------------


async def _search_companies_house(query: str) -> list[RegistryRecord]:
    key = _companies_house_key()
    if not key:
        raise HTTPException(status_code=503, detail="Companies House is not configured")
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            response = await client.get(
                COMPANIES_HOUSE_URL,
                params={"q": query, "items_per_page": str(MAX_RESULTS)},
                auth=(key, ""),
            )
            response.raise_for_status()
            payload = response.json()
    except httpx.HTTPError as exc:
        # The exception names the URL, never the key (basic auth is a header).
        logger.warning("Companies House search failed: %s", type(exc).__name__)
        raise HTTPException(status_code=502, detail="Companies House unavailable") from exc
    return [r for r in (companies_house_record(item) for item in _items(payload, "items")) if r]


def companies_house_record(item: object) -> RegistryRecord | None:
    if not isinstance(item, dict):
        return None
    name = str(item.get("title") or "").strip()
    number = str(item.get("company_number") or "").strip()
    if not name or not number:
        return None
    return RegistryRecord(
        source="companies_house",
        source_id=number,
        name=name,
        country_code="GB",
        registration_number=number,
        address=(str(item.get("address_snippet") or "").strip() or None),
        legal_form=item.get("company_type"),
        status=item.get("company_status"),
        founded_date=_date_only(item.get("date_of_creation")),
        url=f"https://find-and-update.company-information.service.gov.uk/company/{number}",
    )


# ---------------------------------------------------------------------------
# VIES
# ---------------------------------------------------------------------------


def vat_number(query: str, country: str | None) -> tuple[str, str]:
    """«FR 40 303 265 045» → ("FR", "40303265045"). The number's own prefix
    wins over the company's country; only letters and digits reach the URL."""
    text = re.sub(r"[^A-Z0-9]", "", query.upper())
    prefix = "GR" if text[:2] == "EL" else text[:2]
    if prefix in VIES_COUNTRIES and any(c.isdigit() for c in text[2:]):
        country, text = prefix, text[2:]
    if country not in VIES_COUNTRIES or not re.fullmatch(r"[A-Z0-9]{2,12}", text) or not any(c.isdigit() for c in text):
        raise HTTPException(status_code=422, detail="a VAT number of a listed EU country is needed")
    return country, text


async def _search_vies(query: str, country: str | None) -> list[RegistryRecord]:
    iso, number = vat_number(query, country)
    url = VIES_URL.format(state="EL" if iso == "GR" else iso, number=number)
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            response = await client.get(url, headers={"Accept": "application/json"})
            response.raise_for_status()
            payload = response.json()
    except httpx.HTTPError as exc:
        logger.warning("VIES lookup failed: %s", type(exc).__name__)
        raise HTTPException(status_code=502, detail="VIES unavailable") from exc
    # A member state that is down answers 200 with its own error code: that
    # is not «no such number».
    if not isinstance(payload, dict) or payload.get("userError") not in ("VALID", "INVALID"):
        logger.warning("VIES answered without a verdict")
        raise HTTPException(status_code=502, detail="VIES unavailable")
    record = vies_record(payload, iso, number)
    return [record] if record else []


def vies_record(payload: dict[str, object], country: str, number: str) -> RegistryRecord | None:
    name = " ".join(str(payload.get("name") or "").split())
    if payload.get("isValid") is not True or not name.strip("-"):
        return None
    lines = [" ".join(line.split()) for line in str(payload.get("address") or "").splitlines()]
    address = _join_address([line for line in lines if line.strip("-")])
    return RegistryRecord(
        source="vies",
        source_id=f"{'EL' if country == 'GR' else country}{number}",
        name=name,
        country_code=country,
        registration_number=None,
        address=address,
        legal_form=None,
        status=None,
        founded_date=None,
        url=None,
    )


# ---------------------------------------------------------------------------
# Orginfo and DaData: by number, with our own key
# ---------------------------------------------------------------------------

_cache: dict[tuple[str, str, str], tuple[float, list[RegistryRecord]]] = {}


async def _staff_lookup(source: str, query: str, country: str | None) -> list[RegistryRecord]:
    number = re.sub(r"\D", "", query)
    iso = "UZ" if source == "orginfo" else (country or ("KZ" if len(number) == 12 else "RU"))
    lengths = (9,) if source == "orginfo" else DADATA_REGISTERS.get(iso, ("", ()))[1]
    if len(number) not in lengths:
        raise HTTPException(status_code=422, detail="a tax number of this country is needed")
    key = (source, iso, number)
    held = _cache.get(key)
    if held and held[0] > time.monotonic():
        return held[1]
    records = await (_orginfo(number) if source == "orginfo" else _dadata(number, iso))
    if records:
        if len(_cache) >= CACHE_SIZE:
            _cache.pop(next(iter(_cache)))
        _cache[key] = (time.monotonic() + CACHE_SECONDS, records)
    return records


async def _orginfo(tin: str) -> list[RegistryRecord]:
    key = _orginfo_key()
    if not key:
        raise HTTPException(status_code=503, detail="Orginfo is not configured")
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            response = await client.get(
                ORGINFO_URL.format(tin=tin), headers={"Authorization": f"Bearer {key}", "Accept": "application/json"}
            )
            # Not found is an answer; an empty balance or a refused key is not.
            if response.status_code == 404:
                return []
            response.raise_for_status()
            payload = response.json()
    except httpx.HTTPError as exc:
        status = exc.response.status_code if isinstance(exc, httpx.HTTPStatusError) else type(exc).__name__
        logger.warning("Orginfo lookup failed: %s", status)
        raise HTTPException(status_code=502, detail="Orginfo unavailable") from exc
    record = orginfo_record(payload)
    return [record] if record else []


def _localized(value: object) -> str | None:
    """Orginfo names come in three languages; the Uzbek one is the registered."""
    if not isinstance(value, dict):
        return None
    return next((str(value[k]).strip() for k in ("uz", "ru", "en") if value.get(k)), None)


def orginfo_record(item: object) -> RegistryRecord | None:
    if not isinstance(item, dict):
        return None
    name, tin = _localized(item.get("name")), str(item.get("tin") or "")
    if not name or not tin:
        return None
    form = item.get("legal_form")
    url = str(item.get("orginfo_url") or "")
    return RegistryRecord(
        source="orginfo",
        source_id=tin,
        name=name,
        country_code="UZ",
        registration_number=tin,
        address=(str(item.get("address") or "").strip() or None),
        legal_form=_localized(form.get("name")) if isinstance(form, dict) else None,
        status=item.get("status"),
        founded_date=_date_only(item.get("registered_at")),
        url=url if url.startswith("https://") else None,
    )


async def _dadata(number: str, iso: str) -> list[RegistryRecord]:
    key = _dadata_key()
    if not key:
        raise HTTPException(status_code=503, detail="DaData is not configured")
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            response = await client.post(
                DADATA_URL.format(register=DADATA_REGISTERS[iso][0]),
                json={"query": number},
                headers={"Authorization": f"Token {key}", "Accept": "application/json"},
            )
            response.raise_for_status()
            payload = response.json()
    except httpx.HTTPError as exc:
        status = exc.response.status_code if isinstance(exc, httpx.HTTPStatusError) else type(exc).__name__
        logger.warning("DaData lookup failed: %s", status)
        raise HTTPException(status_code=502, detail="DaData unavailable") from exc
    records = [r for r in (dadata_record(item, iso) for item in _items(payload, "suggestions")) if r]
    return records[:MAX_RESULTS]


def dadata_record(item: object, iso: str) -> RegistryRecord | None:
    data = item.get("data") if isinstance(item, dict) else None
    if not isinstance(data, dict):
        return None
    if iso == "KZ":
        name, number, address = data.get("name_ru") or data.get("name_kz"), data.get("bin"), data.get("address_ru")
        form, status, since = None, data.get("status"), data.get("registration_date")
    else:
        state, opf = data.get("state") or {}, data.get("opf") or {}
        name, number = item.get("value"), data.get("inn")
        address = (data.get("address") or {}).get("value")
        form, status, since = opf.get("short"), state.get("status"), state.get("registration_date")
    if not name or not number:
        return None
    return RegistryRecord(
        source="dadata",
        source_id=str(number),
        name=str(name).strip(),
        country_code=iso,
        registration_number=str(number),
        address=(str(address or "").strip() or None),
        legal_form=form,
        status=status,
        founded_date=_day(since),
        url=None,
    )


def _day(value: object) -> str | None:
    """Milliseconds since 1970 (the Russian register) or an ISO date."""
    if isinstance(value, (int, float)):
        return datetime.fromtimestamp(value / 1000, UTC).date().isoformat()
    text = _date_only(value)
    return text if text and re.fullmatch(r"\d{4}-\d{2}-\d{2}", text) else None


# ---------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------


def _items(payload: object, key: str) -> list[object]:
    if not isinstance(payload, dict):
        raise HTTPException(status_code=502, detail="unexpected registry payload")
    items = payload.get(key) or []
    return items if isinstance(items, list) else []


def _join_address(parts: list[object]) -> str | None:
    text = ", ".join(str(p).strip() for p in parts if p and str(p).strip())
    return text or None


def _date_only(value: object) -> str | None:
    text = str(value or "").strip()
    return text[:10] if len(text) >= 10 else None
