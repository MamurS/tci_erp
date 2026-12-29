"""TCI ERP analytics service: credit rating, credit limit, user provisioning.

Publicly deployed from Phase 3d (see README "Deployment"). A company's rating is
calculated and STORED here (/rate): the database composes the figures, the
browser only names the statement. The /users endpoints reach Supabase with the
service_role key too, because creating auth users cannot be done from the
browser; that key never leaves this process.

Everything about being reachable from the internet lives in app/hardening.py
and app/settings.py: the CORS allowlist, the body cap, the request deadline,
the opaque 500 and the structured access log.
"""

from __future__ import annotations

import logging
import os

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from credit_engine import __version__ as engine_version
from credit_engine.scoring.tables import GRADE_BANDS

from app.compute import compute_limit, compute_rating
from app.fx import router as fx_router
from app.mail import router as mail_router
from app.rate import router as rate_router
from app.registry import router as registry_router
from app.sanctions import router as sanctions_router
from app.hardening import (
    AccessLogMiddleware,
    RequestSizeLimitMiddleware,
    SecurityHeadersMiddleware,
    TimeoutMiddleware,
    throttle_compute,
)
from app.settings import get_settings
from app.users import router as users_router
from app.schemas import (
    GradeBandOut,
    CreditLimitRequest,
    CreditLimitResponse,
    HealthResponse,
    RatingResponse,
    StatementPayload,
)

# Provisioning writes an audit line per action (who created or reset whom).
# uvicorn does not configure application loggers, so without this the calls
# would be silent. Never add the temporary password or the service key to a
# log record - see app/users.py.
logging.basicConfig(
    level=os.environ.get("LOG_LEVEL", "INFO"),
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)

app = FastAPI(
    title="TCI Analytics",
    version=engine_version,
    description=(
        "Credit rating and credit limit service for TCI ERP. "
        "Rating scale 1-100, lower is better."
    ),
)

settings = get_settings()

# Middleware runs in reverse registration order, so the access log is added
# last to wrap everything below it - including the 413 and the 504.
app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(RequestSizeLimitMiddleware, max_bytes=settings.max_body_bytes)
app.add_middleware(TimeoutMiddleware, seconds=settings.request_timeout_seconds)

# The deployed frontend is Cloudflare Pages: one production origin plus a
# per-commit preview subdomain, which cannot be listed literally. Everything
# else is refused - there is no "*" here any more.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_origin_regex=settings.preview_origin_regex(),
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
    max_age=600,
)
app.add_middleware(AccessLogMiddleware, settings=settings)


@app.exception_handler(Exception)
async def unhandled_exception(request: Request, exc: Exception) -> JSONResponse:
    """Last resort. AccessLogMiddleware normally catches and logs first; this
    exists so that no code path can return a traceback to a caller."""
    request_id = getattr(request.state, "request_id", None)
    logging.getLogger("app").exception("unhandled exception on %s", request.url.path)
    return JSONResponse(
        status_code=500, content={"detail": "internal error", "request_id": request_id}
    )

app.include_router(fx_router)
# Official company registries (GLEIF, Companies House) — app/registry.py.
app.include_router(mail_router)
# The rating of a company we hold: read and stored by the database — app/rate.py.
app.include_router(rate_router)
app.include_router(registry_router)
# The official sanctions lists, imported every day — app/sanctions.py.
app.include_router(sanctions_router)
# User provisioning. Holds the service_role key - see app/users.py.
app.include_router(users_router)


@app.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse(status="ok", engine_version=engine_version)


@app.post("/rating", response_model=RatingResponse, dependencies=[Depends(throttle_compute)])
def rating(payload: StatementPayload) -> RatingResponse:
    """A calculation on figures the caller sends. Stores nothing: a rating of a
    company in the database is /rate's (app/rate.py)."""
    return compute_rating(payload)


@app.post("/credit-limit", response_model=CreditLimitResponse, dependencies=[Depends(throttle_compute)])
def credit_limit(payload: CreditLimitRequest) -> CreditLimitResponse:
    return compute_limit(payload)


@app.get("/grade-scale", response_model=list[GradeBandOut])
def grade_scale() -> list[GradeBandOut]:
    """Grade zone boundaries of the rating scale (1-100, lower is better).

    Single source of truth is credit_engine.scoring.tables.GRADE_BANDS; the
    frontend renders the GradeScale component from this - never hardcodes.
    """
    bands: list[GradeBandOut] = []
    lower = 0.0
    for band in GRADE_BANDS:
        bands.append(
            GradeBandOut(
                code=band.code,
                label_key=band.label_key,
                lower=lower,
                upper=band.upper,
                risk_coefficient=band.risk_coefficient,
                family=band.code[0],
            )
        )
        lower = band.upper
    return bands
