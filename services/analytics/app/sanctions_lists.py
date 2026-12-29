"""Reading the official sanctions lists as their publishers publish them.

The Python twin of TCI_ERP/src/features/sanctions/lists/parse.ts, which the
import screen uses for a file a person brings. The two must read a file the
same way: tests/golden/sanctions_lists.json is written by the TypeScript side
(parse.golden.test.ts) and read here. Pure: text in, parties out.
"""

from __future__ import annotations

import csv
import datetime as dt
import io
import json
import re
from collections import Counter
from collections.abc import Iterable, Iterator
from dataclasses import dataclass
from email.utils import parsedate_to_datetime
from typing import Any

Entry = dict[str, Any]

#: Upper bounds the database checks (0091).
MAX_NAMES = 300
MAX_NAME = 500
MAX_REMARKS = 2000

#: What JavaScript's \s and trim() call white space; Python's differ.
_SPACE = "\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"
_SPACES = re.compile(f"[{_SPACE}]+")
_ISO = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}")
_DMY = re.compile(r"([0-9]{1,2})/([0-9]{1,2})/([0-9]{4})")
_MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]

csv.field_size_limit(10_000_000)


class ListFormatError(ValueError):
    """The file is not the list it is supposed to be: format | empty | aliases."""


@dataclass(frozen=True)
class ParsedList:
    published_at: str | None
    entries: list[Entry]


def clean(value: str | None) -> str:
    return _SPACES.sub(" ", value or "").strip(" ")


def _rows(text: str, delimiter: str) -> Iterator[list[str]]:
    source = io.StringIO(text.removeprefix("\ufeff"), newline="")
    for row in csv.reader(source, delimiter=delimiter, skipinitialspace=True):
        if any(clean(field) for field in row):
            yield row


def _uniq(values: Iterable[str]) -> list[str]:
    seen: dict[str, str] = {}
    for value in values:
        if text := clean(value):
            seen.setdefault(text.lower(), text)
    return list(seen.values())


def _add_name(names: list[dict[str, Any]], name: str, primary: bool) -> None:
    text = clean(name)[:MAX_NAME]
    if not text:
        return
    for existing in names:
        if existing["n"].lower() == text.lower():
            existing["p"] = existing["p"] or primary
            return
    if len(names) < MAX_NAMES:
        names.append({"n": text, "p": primary})


def _entry(ref: str, kind: str, listed_on: str | None, remarks: str) -> Entry:
    return {
        "ref": ref, "kind": kind, "names": [], "programmes": [], "countries": [],
        "birth_dates": [], "listed_on": listed_on, "remarks": remarks or None,
    }  # fmt: skip


def _settle(entry: Entry) -> Entry:
    """At most one primary name, and one there always is."""
    seen = False
    for name in entry["names"]:
        name["p"] = name["p"] and not seen
        seen = seen or name["p"]
    if not seen and entry["names"]:
        entry["names"][0]["p"] = True
    for key in ("programmes", "countries", "birth_dates"):
        entry[key] = _uniq(entry[key])
    if entry["remarks"]:
        entry["remarks"] = entry["remarks"][:MAX_REMARKS]
    return entry


def _iso(value: str | None) -> str | None:
    text = clean(value)
    if _ISO.fullmatch(text):
        return text
    if m := _DMY.fullmatch(text):
        return f"{m[3]}-{m[2].zfill(2)}-{m[1].zfill(2)}"
    return None


class _Columns:
    """Fields of a row by the name of their column; '' for a missing one."""

    def __init__(self, head: list[str]) -> None:
        self._index: dict[str, int] = {}
        for i, name in enumerate(head):
            self._index.setdefault(clean(name), i)

    def __contains__(self, name: str) -> bool:
        return name in self._index

    def get(self, row: list[str], name: str) -> str:
        i = self._index.get(name, -1)
        return clean(row[i]) if 0 <= i < len(row) else ""


# -- OFAC SDN (sdn.csv + alt.csv) -------------------------------------------


def _ofac(row: list[str], i: int) -> str:
    """OFAC writes «-0-» for an empty field."""
    value = clean(row[i]) if i < len(row) else ""
    return "" if value == "-0-" else value


def parse_ofac_sdn(sdn: str, alt: str | None) -> ParsedList:
    by_ref: dict[str, Entry] = {}
    any_row = False
    for r in _rows(sdn, ","):
        any_row = True
        if len(r) < 4 or not re.fullmatch(r"[0-9]+", clean(r[0])):
            continue
        kind = {"individual": "person", "vessel": "vessel", "aircraft": "aircraft"}.get(_ofac(r, 2).lower(), "entity")
        remarks = _ofac(r, 11)
        entry = _entry(clean(r[0]), kind, None, remarks)
        entry["programmes"] = re.split(r"\]\s*\[", re.sub(r"^\[|\]$", "", _ofac(r, 3)))
        _add_name(entry["names"], _ofac(r, 1), True)
        entry["birth_dates"] = [clean(m).removesuffix(".") for m in re.findall(r"\bDOB ([^;]+)", remarks)]
        entry["countries"] = [
            clean(m).removesuffix(".") for m in re.findall(r"\b(?:nationality|citizen) ([^;]+)", remarks, re.IGNORECASE)
        ]
        if entry["names"]:
            by_ref[entry["ref"]] = entry
    if alt is not None:
        matched = aliases = 0
        for r in _rows(alt, ","):
            aliases += 1
            if entry := by_ref.get(clean(r[0])):
                matched += 1
                _add_name(entry["names"], _ofac(r, 3), False)
        if aliases and not matched:
            raise ListFormatError("aliases")
    if not by_ref:
        raise ListFormatError("format" if any_row else "empty")
    return ParsedList(None, [_settle(e) for e in by_ref.values()])


# -- UN Security Council consolidated list (XML) ------------------------------
#
# Read as text, as parse.ts does: no XML parser, so nothing to expand or fetch.

_NAMED = {"&quot;": '"', "&apos;": "'", "&lt;": "<", "&gt;": ">"}


def _decode_xml(text: str) -> str:
    text = re.sub(r"<!\[CDATA\[(.*?)\]\]>", r"\1", text, flags=re.DOTALL)
    text = re.sub(r"&#x([0-9a-fA-F]+);", lambda m: chr(int(m[1], 16)), text)
    text = re.sub(r"&#([0-9]+);", lambda m: chr(int(m[1])), text)
    for name, char in _NAMED.items():
        text = text.replace(name, char)
    return text.replace("&amp;", "&")


def _blocks(xml: str, tag: str) -> Iterator[str]:
    opening, closing = f"<{tag}>", f"</{tag}>"
    at = 0
    while (a := xml.find(opening, at)) >= 0 and (b := xml.find(closing, a)) >= 0:
        yield xml[a + len(opening) : b]
        at = b + len(closing)


def _texts(xml: str, tag: str) -> list[str]:
    return [clean(_decode_xml(re.sub(r"<[^>]+>", " ", v))) for v in _blocks(xml, tag)]


def _text(xml: str, tag: str) -> str:
    return next(iter(_texts(xml, tag)), "")


def _un_entry(block: str, kind: str) -> Entry | None:
    ref = _text(block, "REFERENCE_NUMBER") or _text(block, "DATAID")
    if not ref:
        return None
    entry = _entry(ref, kind, _iso(_text(block, "LISTED_ON")), _text(block, "COMMENTS1"))
    entry["programmes"] = [_text(block, "UN_LIST_TYPE")]
    parts = (_text(block, t) for t in ("FIRST_NAME", "SECOND_NAME", "THIRD_NAME", "FOURTH_NAME"))
    _add_name(entry["names"], " ".join(p for p in parts if p), True)
    _add_name(entry["names"], _text(block, "NAME_ORIGINAL_SCRIPT"), False)
    for tag in ("INDIVIDUAL_ALIAS", "ENTITY_ALIAS"):
        for alias in _blocks(block, tag):
            _add_name(entry["names"], _text(alias, "ALIAS_NAME"), False)
    for nationality in _blocks(block, "NATIONALITY"):
        entry["countries"] += _texts(nationality, "VALUE")
    for tag in ("ENTITY_ADDRESS", "INDIVIDUAL_ADDRESS"):
        entry["countries"] += [_text(address, "COUNTRY") for address in _blocks(block, tag)]
    for birth in _blocks(block, "INDIVIDUAL_DATE_OF_BIRTH"):
        span = "–".join(y for y in (_text(birth, "FROM_YEAR"), _text(birth, "TO_YEAR")) if y)
        if day := _text(birth, "DATE") or _text(birth, "YEAR") or span:
            entry["birth_dates"].append(day[:10])
    return _settle(entry) if entry["names"] else None


def parse_un(xml: str) -> ParsedList:
    if "<CONSOLIDATED_LIST" not in xml:
        raise ListFormatError("format")
    generated = re.search(r'dateGenerated="([0-9]{4}-[0-9]{2}-[0-9]{2})', xml)
    found = [_un_entry(b, "person") for b in _blocks(xml, "INDIVIDUAL")]
    found += [_un_entry(b, "entity") for b in _blocks(xml, "ENTITY")]
    if not (entries := [e for e in found if e]):
        raise ListFormatError("empty")
    return ParsedList(generated[1] if generated else None, entries)


# -- EU consolidated financial sanctions list (CSV 1.1, «;») ------------------


def parse_eu(text: str) -> ParsedList:
    rows = _rows(text, ";")
    col = _Columns(next(rows, []))
    if "Entity_LogicalId" not in col or "NameAlias_WholeName" not in col:
        raise ListFormatError("format")
    by_id: dict[str, Entry] = {}
    generated: str | None = None
    for r in rows:
        if not (key := col.get(r, "Entity_LogicalId")):
            continue
        generated = generated or _iso(col.get(r, "fileGenerationDate"))
        if (entry := by_id.get(key)) is None:
            kind = col.get(r, "Entity_SubjectType_ClassificationCode").lower()
            entry = by_id[key] = _entry(
                col.get(r, "Entity_EU_ReferenceNumber") or key,
                {"person": "person", "enterprise": "entity"}.get(kind, "other"),
                _iso(col.get(r, "Entity_Regulation_PublicationDate")),
                col.get(r, "Entity_Remark"),
            )
        _add_name(entry["names"], col.get(r, "NameAlias_WholeName"), not entry["names"])
        entry["programmes"].append(col.get(r, "Entity_Regulation_Programme"))
        entry["countries"] += [col.get(r, "Address_CountryDescription"), col.get(r, "Citizenship_CountryDescription")]
        entry["birth_dates"].append(col.get(r, "BirthDate_BirthDate") or col.get(r, "BirthDate_Year"))
    kept = {key: _settle(e) for key, e in by_id.items() if e["names"]}
    if not kept:
        raise ListFormatError("empty")
    # The reference is not unique for every party: the logical id tells apart.
    shared = Counter(e["ref"] for e in kept.values())
    for key, entry in kept.items():
        if shared[entry["ref"]] > 1:
            entry["ref"] = f"{entry['ref']}#{key}"
    return ParsedList(generated, list(kept.values()))


# -- UK Sanctions List (CSV) --------------------------------------------------


def parse_uk(text: str) -> ParsedList:
    """«Report Date: 27-Oct-2026», then a header, then a row per name."""
    first = re.match(r"\ufeff?([^\r\n]*)", text)
    reported = re.search(r"Report Date:\s*([0-9]{1,2})-([A-Za-z]{3})-([0-9]{4})", first[1] if first else "")
    published = None
    if reported:
        month = reported[2].lower()
        published = f"{reported[3]}-{(_MONTHS.index(month) if month in _MONTHS else 0) + 1:02d}-{reported[1].zfill(2)}"
    rows = _rows(text, ",")
    head = next((r for r in rows if "Unique ID" in map(clean, r)), None)
    if head is None or "Name 6" not in (col := _Columns(head)):
        raise ListFormatError("format")
    kinds = {"individual": "person", "entity": "entity", "ship": "vessel"}
    by_id: dict[str, Entry] = {}
    for r in rows:
        if not (key := col.get(r, "Unique ID")):
            continue
        if (entry := by_id.get(key)) is None:
            entry = by_id[key] = _entry(
                key,
                kinds.get(col.get(r, "Designation Type").lower(), "other"),
                _iso(col.get(r, "Date Designated")),
                col.get(r, "Other Information"),
            )
        name = " ".join(p for p in (col.get(r, f"Name {i}") for i in range(1, 7)) if p)
        _add_name(entry["names"], name, "primary" in col.get(r, "Name type").lower())
        _add_name(entry["names"], col.get(r, "Name non-latin script"), False)
        entry["programmes"].append(col.get(r, "Regime Name"))
        entry["countries"] += [*re.split(r"[;,]", col.get(r, "Nationality(/ies)")), col.get(r, "Address Country")]
        entry["birth_dates"].append(col.get(r, "D.O.B"))
    if not (entries := [_settle(e) for e in by_id.values() if e["names"]]):
        raise ListFormatError("empty")
    return ParsedList(published, entries)


# -- What an import needs besides the parties ---------------------------------


def published_on(stated: str | None, last_modified: str | None, today: dt.date) -> dt.date | None:
    """The date the file states (UN, EU, UK), else the day the publisher last
    changed it (OFAC's CSV states none), never later than today."""
    day: dt.date | None = None
    try:
        if stated:
            day = dt.date.fromisoformat(stated)
        elif last_modified:
            day = parsedate_to_datetime(last_modified).date()
    except ValueError:
        return None
    return min(day, today) if day else None


def batches(entries: list[Entry], max_count: int = 500, max_chars: int = 900_000) -> Iterator[list[Entry]]:
    """For tci.add_sanctions_list_entries: at most 1000 parties, and a size that
    stays well under the API's body limit."""
    part: list[Entry] = []
    size = 0
    for entry in entries:
        length = len(json.dumps(entry, ensure_ascii=False))
        if part and (len(part) >= max_count or size + length > max_chars):
            yield part
            part, size = [], 0
        part.append(entry)
        size += length
    if part:
        yield part
