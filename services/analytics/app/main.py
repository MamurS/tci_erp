"""TCI ERP analytics service: credit rating, credit limit, user provisioning.

Publicly deployed from Phase 3d (see README "Deployment"). The rating and
limit endpoints have no database access - the frontend supplies statement
data in the request and persists results to Supabase. The /users endpoints DO
reach Supabase, with the service_role key, because creating auth users cannot
be done from the browser; that key never leaves this process.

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

from credit_engine import CompanyFinancials
from credit_engine import __version__ as engine_version
from credit_engine.limits import calculate_limit, limit_score
from credit_engine.ratios import build_ratio_reports, comparable_history
from credit_engine.risk_context import (
    GradeAdjustment,
    adjust_grade,
    apply_risk_context,
    effective_score,
)
from credit_engine.scoring.calculator import FactorInputs, calculate_rating
from credit_engine.scoring.tables import GRADE_BANDS, grade_for

from app.adapter import build_company
from app.fx import router as fx_router
from app.mail import router as mail_router
from app.registry import router as registry_router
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
    LimitModelTrace,
    RatingAdjustment,
    RatingComponent,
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
app.include_router(registry_router)
# User provisioning. Holds the service_role key - see app/users.py.
app.include_router(users_router)


def _factor_inputs(
    payload: StatementPayload,
) -> tuple[FactorInputs, list[str], CompanyFinancials]:
    company, warnings = build_company(payload)
    reports = build_ratio_reports(company)
    latest = reports[-1]
    inputs = FactorInputs(
        ratios=latest.ratios,
        dynamics=latest.dynamics,
        age_years=company.age_years,
        exchange_rate_usd=company.exchange_rate_usd,
    )
    return inputs, warnings, company


@app.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse(status="ok", engine_version=engine_version)


@app.post("/rating", response_model=RatingResponse, dependencies=[Depends(throttle_compute)])
def rating(payload: StatementPayload) -> RatingResponse:
    inputs, adapter_warnings, company = _factor_inputs(payload)
    result = calculate_rating(company, inputs)
    if payload.risk_context is not None:
        result = apply_risk_context(result, payload.risk_context)

    return RatingResponse(
        score=result.score,
        grade=result.grade,
        grade_label_key=result.grade_label_key,
        data_coverage=result.data_coverage,
        components=[
            RatingComponent(
                factor=f.factor,
                value=f.value,
                score=f.score,
                weight=f.weight,
                status=str(f.status),
                band=f.band_label,
            )
            for f in result.factors
        ],
        adjustments=[
            RatingAdjustment(
                code=a.code,
                detail=a.detail,
                rating_before=round(a.rating_before, 1),
                rating_after=round(a.rating_after, 1),
            )
            for a in result.adjustments
        ],
        warnings=[*adapter_warnings, *result.warnings],
        engine_version=engine_version,
        base_grade=result.base_grade,
        effective_score=result.effective_score,
        risk_context=result.risk_context,
        risk_adjustments=result.risk_adjustments,
    )


@app.post("/credit-limit", response_model=CreditLimitResponse, dependencies=[Depends(throttle_compute)])
def credit_limit(payload: CreditLimitRequest) -> CreditLimitResponse:
    inputs, _, company = _factor_inputs(payload)

    # The limit follows the grade IN FORCE: with a risk context the score is
    # placed in the adjusted grade's band first (credit_engine.risk_context).
    score = effective = payload.rating_score
    base_grade: str | None = None
    adjustment: GradeAdjustment | None = None
    if payload.risk_context is not None:
        base_grade = grade_for(payload.rating_score).code
        adjustment = adjust_grade(base_grade, payload.risk_context)
        effective = effective_score(payload.rating_score, base_grade, adjustment.grade)
        score = limit_score(payload.rating_score, effective)

    result = calculate_limit(
        score,
        inputs.ratios,
        payload.currency,
        company.exchange_rate_usd,
        history=comparable_history(company, build_ratio_reports(company)),
        facts=payload.limit_facts,
    )
    return CreditLimitResponse(
        suggested_limit=result.recommended_limit,
        currency=result.currency,
        model_used=result.model_used,
        trace=[
            LimitModelTrace(
                model=m.model,
                limit=m.limit,
                components=m.components,
                reasons=m.reasons,
            )
            for m in result.models
        ],
        reasons=result.reasons,
        reductions=result.reductions,
        reduction_factor=result.reduction_factor,
        engine_version=engine_version,
        base_grade=base_grade,
        grade=adjustment.grade if adjustment else None,
        effective_score=effective if adjustment else None,
        risk_context=payload.risk_context,
        risk_adjustments=adjustment.lines if adjustment else None,
    )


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
