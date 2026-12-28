"""Letters to policyholders about their portal notices (migration 0130).

    POST /mail/run      sends the letters that wait; the Worker's schedule only
    GET  /mail/status   can letters be sent, and from whom; admin
    POST /mail/test     a sample letter to the admin's own address

The database decides who is written to about what (tci.client_emails_*); this
module turns the notices into a letter, hands it to the mail server and reports
back. The words are mail_texts.json, generated from the portal's own locale
files, so a letter and the portal say the same thing.

Any SMTP server will do: the company's mailbox or a sending service. Its
password is read here from the environment and never logged or returned.
"""

from __future__ import annotations

import asyncio
import datetime as dt
import html
import json
import logging
import os
import re
import smtplib
import ssl
import time
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal
from email.headerregistry import Address
from email.message import EmailMessage
from pathlib import Path
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel

from app.hardening import throttle_compute
from app.supabase_admin import SupabaseAdmin, SupabaseAdminError, SupabaseConfigError
from app.users import Caller, get_caller

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/mail", tags=["mail"], dependencies=[Depends(throttle_compute)])

TEXTS: dict[str, Any] = json.loads((Path(__file__).parent / "mail_texts.json").read_text("utf-8"))
TASHKENT = dt.timezone(dt.timedelta(hours=5))

#: One run stops well inside the request deadline (30 s); the rest waits for
#: the next one, five minutes later.
MAX_LETTERS = 20
BUDGET_SECONDS = 18.0
SMTP_TIMEOUT = 10.0
#: Notices written out in one letter; more are counted, and read in the portal.
MAX_ITEMS = 10


# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class MailSettings:
    host: str
    port: int
    username: str
    password: str
    sender: str
    sender_name: str
    reply_to: str
    portal_url: str

    @property
    def missing(self) -> list[str]:
        needed = {"SMTP_HOST": self.host, "SMTP_PASSWORD": self.password, "MAIL_FROM": self.sender}
        return [name for name, value in needed.items() if not value]


def mail_settings() -> MailSettings:
    sender = os.environ.get("MAIL_FROM", "").strip()
    port = os.environ.get("SMTP_PORT", "").strip()
    return MailSettings(
        host=os.environ.get("SMTP_HOST", "").strip(),
        port=int(port) if port.isdigit() else 465,
        username=os.environ.get("SMTP_USERNAME", "").strip() or sender,
        password=os.environ.get("SMTP_PASSWORD", ""),
        sender=sender,
        sender_name=os.environ.get("MAIL_FROM_NAME", "").strip() or "TCI ERP",
        reply_to=os.environ.get("MAIL_REPLY_TO", "").strip(),
        portal_url=(os.environ.get("PORTAL_URL", "").strip() or "https://tci-erp.pages.dev").rstrip("/"),
    )


# ---------------------------------------------------------------------------
# The letter
# ---------------------------------------------------------------------------


def _money(value: Any, currency: Any) -> str:
    if value is None:
        return ""
    whole = Decimal(str(value)).quantize(Decimal(1), rounding=ROUND_HALF_UP)
    return f"{whole:,} {currency or ''}".strip()


def _day(value: Any, language: str) -> str:
    if not value:
        return ""
    text = str(value)
    if len(text) > 10:
        day = dt.datetime.fromisoformat(text).astimezone(TASHKENT).date()
    else:
        day = dt.date.fromisoformat(text)
    pattern: str = TEXTS[language]["months"][day.month - 1]
    return pattern.replace("{d}", f"{day.day:02d}").replace("{y}", str(day.year))


def notice_values(notice: dict[str, Any], language: str) -> dict[str, str]:
    """The printable values: src/features/notices/model.ts `noticeText`."""
    p = notice.get("params") or {}
    values = {k: str(p[k]) for k in ("buyer", "claim", "invoice", "statement", "offer", "contract", "number") if p.get(k) is not None}
    values |= {k: _day(p.get(k), language) for k in ("until", "from", "to", "due")}
    values["amount"] = _money(p.get("amount"), p.get("currency"))
    values["previous"] = _money(p.get("previous"), p.get("previous_currency") or p.get("currency"))
    values["policy"] = notice.get("policy_number") or ""
    values["date"] = _day(notice.get("at"), language)
    return values


def _fill(text: str, values: dict[str, str]) -> str:
    return re.sub(r"\{\{(\w+)\}\}", lambda m: values.get(m[1], ""), text)


def notice_lines(notice: dict[str, Any], language: str) -> tuple[str, str]:
    """Title and detail; a detail that would have a hole is left out."""
    words = TEXTS[language]["kinds"][notice["kind"]]
    values = notice_values(notice, language)
    detail = words["detail"]
    holes = [name for name in re.findall(r"\{\{(\w+)\}\}", detail) if not values.get(name)]
    return _fill(words["title"], values), "" if holes else _fill(detail, values)


def notice_path(notice: dict[str, Any]) -> str:
    kind = notice["kind"]
    for prefix, path in TEXTS["paths"]:
        if kind.startswith(prefix):
            return str(path).replace("{id}", str(notice.get("object_id") or ""))
    return "/portal"


@dataclass(frozen=True)
class Letter:
    subject: str
    text: str
    html: str


def compose(notices: list[dict[str, Any]], language: str, full_name: str | None, portal_url: str, *, sample: bool = False) -> Letter:
    words = TEXTS[language]["letter"]
    shown = [(*notice_lines(n, language), portal_url + notice_path(n), n["severity"] == "critical") for n in notices[:MAX_ITEMS]]
    rest = len(notices) - len(shown)
    greeting = _fill(words["greetingName"], {"name": full_name}) if full_name else words["greeting"]
    critical = any(item[3] for item in shown)
    intro = words["sample"] if sample else words["critical"] if critical else words["intro"]
    subject = shown[0][0] + (f" (+{len(notices) - 1})" if len(notices) > 1 else "")
    more = _fill(words["more"], {"count": str(rest)}) if rest > 0 else ""

    text = [greeting, "", intro, ""]
    for title, detail, link, _ in shown:
        text += [f"• {title}", *([f"  {detail}"] if detail else []), f"  {link}", ""]
    text += [*([more, ""] if more else []), words["footer"], f"{portal_url}/portal/account"]

    esc = html.escape
    rows = "".join(
        f'<tr><td style="padding:0 0 12px"><div style="border:1px solid #dfe3ea;border-left:4px solid {"#c2410c" if urgent else "#5b7bd5"};border-radius:10px;padding:16px 18px">'
        f'<div style="font-size:17px;line-height:1.4;font-weight:600;color:#1f2937">{esc(title)}</div>'
        + (f'<div style="font-size:15px;line-height:1.5;color:#4b5563;padding-top:6px">{esc(detail)}</div>' if detail else "")
        + f'<div style="padding-top:10px"><a href="{esc(link)}" style="font-size:15px;font-weight:600;color:#3454b4">{esc(words["open"])}</a></div>'
        "</div></td></tr>"
        for title, detail, link, urgent in shown
    )
    body = (
        f'<!doctype html><html lang="{language}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">'
        f"<title>{esc(subject)}</title></head>"
        '<body style="margin:0;background:#f3f5f9;font-family:Arial,Helvetica,sans-serif">'
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">'
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:14px">'
        f'<tr><td style="padding:26px 26px 8px;font-size:17px;line-height:1.5;color:#1f2937">{esc(greeting)}</td></tr>'
        f'<tr><td style="padding:0 26px 18px;font-size:16px;line-height:1.5;color:#374151">{esc(intro)}</td></tr>'
        f'<tr><td style="padding:0 26px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">{rows}</table></td></tr>'
        + (f'<tr><td style="padding:0 26px 12px;font-size:15px;color:#4b5563">{esc(more)}</td></tr>' if more else "")
        + f'<tr><td style="padding:12px 26px 26px;font-size:13px;line-height:1.5;color:#5b6472">{esc(words["footer"])} '
        f'<a href="{esc(portal_url)}/portal/account" style="color:#3454b4">{esc(words["settings"])}</a></td></tr>'
        "</table></td></tr></table></body></html>"
    )
    return Letter(subject=subject, text="\n".join(text), html=body)


def build_message(letter: Letter, to: str, message_id: str, settings: MailSettings) -> EmailMessage:
    message = EmailMessage()
    # Names come from the registry: a line break in one must not start a header.
    message["Subject"] = " ".join(letter.subject.split())
    message["From"] = Address(display_name=settings.sender_name, addr_spec=settings.sender)
    message["To"] = Address(addr_spec=to)
    if settings.reply_to:
        message["Reply-To"] = Address(addr_spec=settings.reply_to)
    message["Date"] = dt.datetime.now(dt.UTC)
    # The same on every attempt: a second copy is recognisable as one.
    message["Message-ID"] = f"<{message_id}@{settings.sender.rpartition('@')[2]}>"
    message["Auto-Submitted"] = "auto-generated"
    message.set_content(letter.text)
    message.add_alternative(letter.html, subtype="html")
    return message


# ---------------------------------------------------------------------------
# Sending
# ---------------------------------------------------------------------------


class MailServerError(RuntimeError):
    """The server cannot be used at all: every letter waits."""


def connect(settings: MailSettings) -> smtplib.SMTP:
    """Always encrypted: port 465 from the first byte, any other by STARTTLS."""
    context = ssl.create_default_context()
    try:
        server: smtplib.SMTP
        if settings.port == 465:
            server = smtplib.SMTP_SSL(settings.host, settings.port, timeout=SMTP_TIMEOUT, context=context)
        else:
            server = smtplib.SMTP(settings.host, settings.port, timeout=SMTP_TIMEOUT)
            server.starttls(context=context)
        server.login(settings.username, settings.password)
    except smtplib.SMTPAuthenticationError as exc:
        raise MailServerError("smtp_login_refused") from exc
    except (OSError, smtplib.SMTPException) as exc:
        logger.warning("mail server unavailable: %s", type(exc).__name__)
        raise MailServerError("smtp_unavailable") from exc
    return server


def deliver(server: smtplib.SMTP, message: EmailMessage) -> tuple[bool, str | None, bool]:
    """(sent, error, for good). An answer 5xx about the recipient is final."""
    try:
        server.send_message(message)
    except smtplib.SMTPRecipientsRefused as exc:
        code = next(iter(exc.recipients.values()))[0]
        return False, f"recipient_refused {code}", 500 <= code < 600
    except smtplib.SMTPResponseException as exc:
        return False, f"smtp_{exc.smtp_code}", False
    except ValueError:
        return False, "recipient_refused address", True  # an address no server can take
    except (OSError, smtplib.SMTPException) as exc:
        return False, type(exc).__name__, False
    return True, None, False


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------


def _admin() -> SupabaseAdmin:
    try:
        return SupabaseAdmin()
    except SupabaseConfigError as exc:
        raise HTTPException(status_code=503, detail="mail is not configured") from exc


async def schedule_only(authorization: Annotated[str | None, Header()] = None) -> SupabaseAdmin:
    admin = _admin()
    scheme, _, token = (authorization or "").partition(" ")
    if scheme.lower() != "bearer" or not token.strip() or not admin.is_service_key(token.strip()):
        raise HTTPException(status_code=401, detail="the schedule only")
    return admin


async def admin_only(authorization: Annotated[str | None, Header()] = None) -> Caller:
    caller = await get_caller(authorization)
    if "admin" not in caller.roles:
        raise HTTPException(status_code=403, detail={"code": "admin_only", "message": "admin only"})
    return caller


class RunResponse(BaseModel):
    sent: int
    failed: int


class StatusResponse(BaseModel):
    configured: bool
    missing: list[str]
    sender: str
    sender_name: str
    reply_to: str


class TestResponse(BaseModel):
    address: str


@router.post("/run", response_model=RunResponse)
async def run(admin: Annotated[SupabaseAdmin, Depends(schedule_only)]) -> RunResponse:
    settings = mail_settings()
    if settings.missing:
        raise HTTPException(status_code=503, detail="mail is not configured")
    started = time.monotonic()
    sent = failed = 0
    # The server first: letters are not taken from the queue for nothing.
    try:
        server = await asyncio.to_thread(connect, settings)
    except MailServerError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    try:
        while sent + failed < MAX_LETTERS and time.monotonic() - started < BUDGET_SECONDS:
            rows = await admin.rpc("client_emails_claim", {"p_limit": 1})
            if not rows:
                break
            row = rows[0]
            try:
                letter = compose(row["notices"], row["language"], row.get("full_name"), settings.portal_url)
                message = build_message(letter, row["address"], row["id"], settings)
            except Exception as exc:  # noqa: BLE001 - one bad letter must not hold up the rest
                # Ours to repair, not the mail server's: it is not tried again.
                logger.error("letter %s cannot be written: %s", row["id"], type(exc).__name__)
                result: tuple[bool, str | None, bool] = (False, "cannot_compose", True)
                message = None
            if message is not None:
                result = await asyncio.to_thread(deliver, server, message)
            ok, error, permanent = result
            await admin.rpc(
                "client_email_result",
                {
                    "p_id": row["id"],
                    "p_ok": ok,
                    "p_message_id": message["Message-ID"] if ok and message else None,
                    "p_error": error,
                    "p_permanent": permanent,
                },
            )
            sent, failed = sent + ok, failed + (not ok)
            if not ok and not permanent:
                break  # the server is in trouble; the next run tries again
    except SupabaseAdminError as exc:
        logger.error("mail queue: %s", exc.detail)
        raise HTTPException(status_code=502, detail="database unavailable") from exc
    finally:
        await asyncio.to_thread(_quit, server)
    logger.info("mail: %d sent, %d failed", sent, failed)
    return RunResponse(sent=sent, failed=failed)


def _quit(server: smtplib.SMTP) -> None:
    try:
        server.quit()
    except (OSError, smtplib.SMTPException):
        pass


@router.get("/status", response_model=StatusResponse)
async def status(_: Annotated[Caller, Depends(admin_only)]) -> StatusResponse:
    s = mail_settings()
    return StatusResponse(configured=not s.missing, missing=s.missing, sender=s.sender, sender_name=s.sender_name, reply_to=s.reply_to)


@router.post("/test", response_model=TestResponse)
async def test_letter(language: str, caller: Annotated[Caller, Depends(admin_only)]) -> TestResponse:
    settings = mail_settings()
    if settings.missing:
        raise HTTPException(status_code=503, detail="mail is not configured")
    if language not in ("ru", "en", "uz") or not caller.email:
        raise HTTPException(status_code=422, detail="language must be ru, en or uz")
    now = dt.datetime.now(dt.UTC)
    letter = compose(TEXTS["sample"], language, None, settings.portal_url, sample=True)
    message = build_message(letter, caller.email, f"test-{now:%Y%m%d%H%M%S%f}", settings)
    try:
        server = await asyncio.to_thread(connect, settings)
    except MailServerError as exc:
        raise HTTPException(status_code=502, detail={"code": str(exc), "message": "mail server"}) from exc
    ok, error, _ = await asyncio.to_thread(deliver, server, message)
    await asyncio.to_thread(_quit, server)
    if not ok:
        raise HTTPException(status_code=502, detail={"code": "smtp_refused", "message": error or ""})
    return TestResponse(address=caller.email)
