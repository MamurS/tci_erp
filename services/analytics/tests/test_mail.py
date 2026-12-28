"""Letters to clients (app/mail.py): the words, the queue, the mail server."""

from __future__ import annotations

import smtplib

import pytest
from fastapi.testclient import TestClient

import app.mail as mail
from app.main import app
from app.users import Caller

client = TestClient(app)
KEY = "sb_secret_test"
SCHEDULE = {"Authorization": f"Bearer {KEY}"}


def notice(kind: str = "limit_reduced", severity: str = "critical", **params: object) -> dict:
    return {
        "kind": kind, "severity": severity, "at": "2026-12-27T20:30:00+00:00", "policy_number": "P-1", "object_id": "42",
        "params": {"buyer": "Acme <b>", "amount": 60000.5, "currency": "USD", "previous": 100000, **params},
    }


def row(n: int, **over: object) -> dict:
    return {"id": f"id-{n}", "address": f"c{n}@example.com", "full_name": "Анна", "language": "ru",
            "severity": "critical", "notices": [notice()], **over}


class FakeAdmin:
    def __init__(self) -> None:
        self.queue: list[dict] = []
        self.results: list[dict] = []

    def is_service_key(self, candidate: str) -> bool:
        return candidate == KEY

    async def rpc(self, function: str, args: dict) -> object:
        if function == "client_emails_claim":
            return [self.queue.pop(0)] if self.queue else []
        self.results.append(args)
        return "sent"


class FakeServer:
    def __init__(self) -> None:
        self.sent: list = []
        self.error: Exception | None = None
        self.closed = False

    def send_message(self, message: object) -> None:
        if self.error:
            raise self.error
        self.sent.append(message)

    def quit(self) -> None:
        self.closed = True


@pytest.fixture
def admin(monkeypatch: pytest.MonkeyPatch) -> FakeAdmin:
    fake = FakeAdmin()
    monkeypatch.setattr(mail, "_admin", lambda: fake)
    for name, value in {"SMTP_HOST": "smtp.example.com", "SMTP_PASSWORD": "hidden", "MAIL_FROM": "tci@example.com", "MAIL_FROM_NAME": "Страхование"}.items():
        monkeypatch.setenv(name, value)
    return fake


@pytest.fixture
def server(monkeypatch: pytest.MonkeyPatch) -> FakeServer:
    fake = FakeServer()
    monkeypatch.setattr(mail, "connect", lambda settings: fake)
    return fake


def test_a_notice_reads_as_in_the_portal() -> None:
    title, detail = mail.notice_lines(notice(), "ru")
    assert "Acme <b>" in title and "60,001 USD" in title
    assert "100,000 USD" in detail
    assert mail._day("2026-12-27T20:30:00+00:00", "ru") == "28 дек. 2026"  # the day in Tashkent
    assert mail._day("2027-01-05", "uz") == "05-yan 2027"


def test_a_detail_with_a_hole_is_left_out() -> None:
    assert mail.notice_lines(notice(previous=None), "en")[1] == ""


@pytest.mark.parametrize("language", ["ru", "en", "uz"])
def test_every_kind_can_be_written(language: str) -> None:
    for kind in mail.TEXTS[language]["kinds"]:
        letter = mail.compose([notice(kind, "info")], language, None, "https://p")
        assert "{{" not in letter.subject + letter.text + letter.html
        assert "https://p/portal/" in letter.text


def test_a_letter_escapes_names_and_counts_the_rest() -> None:
    letter = mail.compose([notice()] * 12, "ru", "<i>Анна</i>", "https://p")
    assert "<b>" not in letter.html and "<i>" not in letter.html and "Acme &lt;b&gt;" in letter.html
    assert letter.subject.endswith("(+11)")
    assert mail.TEXTS["ru"]["letter"]["critical"] in letter.text
    assert "2" in letter.text.split("портале: ")[1][:3]


def test_a_line_break_in_a_name_cannot_start_a_header(admin: FakeAdmin) -> None:
    letter = mail.compose([notice(buyer="Acme\r\nBcc: x@evil.example")], "en", None, "https://p")
    message = mail.build_message(letter, "c@example.com", "id", mail.mail_settings())
    assert message["Bcc"] is None and "\n" not in message["Subject"]


def test_run_sends_and_reports(admin: FakeAdmin, server: FakeServer) -> None:
    admin.queue = [row(1), row(2)]
    assert client.post("/mail/run", headers=SCHEDULE).json() == {"sent": 2, "failed": 0}
    assert [r["p_ok"] for r in admin.results] == [True, True]
    assert server.sent[0]["To"] == "c1@example.com" and server.sent[0]["Message-ID"] == "<id-1@example.com>"
    assert server.closed


def test_a_refused_address_does_not_stop_the_rest(admin: FakeAdmin, server: FakeServer) -> None:
    admin.queue = [row(1), row(2)]
    server.error = smtplib.SMTPRecipientsRefused({"c1@example.com": (550, b"no such user")})
    assert client.post("/mail/run", headers=SCHEDULE).json() == {"sent": 0, "failed": 2}
    assert admin.results[0]["p_permanent"] is True and admin.results[0]["p_error"] == "recipient_refused 550"


def test_an_impossible_address_is_final_and_the_rest_goes_out(admin: FakeAdmin, server: FakeServer) -> None:
    admin.queue = [row(1, address="not an address"), row(2)]
    assert client.post("/mail/run", headers=SCHEDULE).json() == {"sent": 1, "failed": 1}
    assert admin.results[0]["p_permanent"] is True
    raw = server.sent[0].as_bytes()
    assert b"Subject: =?utf-8?" in raw and b"Auto-Submitted: auto-generated" in raw


def test_a_server_in_trouble_stops_the_run(admin: FakeAdmin, server: FakeServer) -> None:
    admin.queue = [row(1), row(2)]
    server.error = smtplib.SMTPServerDisconnected("gone")
    assert client.post("/mail/run", headers=SCHEDULE).json() == {"sent": 0, "failed": 1}
    assert admin.results[0]["p_permanent"] is False and len(admin.queue) == 1


def test_an_unknown_kind_is_reported_and_the_rest_goes_out(admin: FakeAdmin, server: FakeServer) -> None:
    admin.queue = [row(1, notices=[notice("something_new")]), row(2)]
    assert client.post("/mail/run", headers=SCHEDULE).json() == {"sent": 1, "failed": 1}
    assert admin.results[0]["p_error"] == "cannot_compose"


def test_no_letter_is_taken_while_the_server_is_down(admin: FakeAdmin, monkeypatch: pytest.MonkeyPatch) -> None:
    def refuse(settings: mail.MailSettings) -> None:
        raise mail.MailServerError("smtp_unavailable")

    monkeypatch.setattr(mail, "connect", refuse)
    admin.queue = [row(1)]
    assert client.post("/mail/run", headers=SCHEDULE).status_code == 502
    assert len(admin.queue) == 1


@pytest.mark.parametrize("headers", [{}, {"Authorization": "Bearer other"}])
def test_run_is_the_schedules_alone(admin: FakeAdmin, headers: dict) -> None:
    assert client.post("/mail/run", headers=headers).status_code == 401


def test_nothing_without_a_mailbox(admin: FakeAdmin, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("SMTP_HOST")
    assert client.post("/mail/run", headers=SCHEDULE).status_code == 503


@pytest.mark.parametrize(("roles", "status"), [({"sales"}, 403), ({"client"}, 403), ({"admin"}, 200)])
def test_status_and_sample_are_admins(
    admin: FakeAdmin, server: FakeServer, monkeypatch: pytest.MonkeyPatch, roles: set[str], status: int
) -> None:
    async def caller(authorization: str | None = None) -> Caller:
        return Caller(user_id="u", email="me@example.com", roles=roles)

    monkeypatch.setattr(mail, "get_caller", caller)
    answer = client.get("/mail/status")
    assert answer.status_code == status and "hidden" not in answer.text
    answer = client.post("/mail/test", params={"language": "uz"})
    assert answer.status_code == status
    assert [m["To"] for m in server.sent] == (["me@example.com"] if status == 200 else [])


def test_the_connection_is_always_encrypted(admin: FakeAdmin, monkeypatch: pytest.MonkeyPatch) -> None:
    steps: list[str] = []

    class Plain:
        def __init__(self, host: str, port: int, timeout: float) -> None:
            steps.append(f"open {port}")

        def starttls(self, context: object) -> None:
            steps.append("tls")

        def login(self, user: str, password: str) -> None:
            steps.append(f"login {user}")

    monkeypatch.setattr(mail.smtplib, "SMTP", Plain)
    monkeypatch.setenv("SMTP_PORT", "587")
    mail.connect(mail.mail_settings())
    assert steps == ["open 587", "tls", "login tci@example.com"]
