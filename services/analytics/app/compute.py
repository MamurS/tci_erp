"""The two calculations of credit_engine in the service's own shapes. Pure: no
network, no database. Used by /rate, which stores the result, and by /rating
and /credit-limit, which only answer it."""

from __future__ import annotations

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
from credit_engine.scoring.tables import grade_for

from app.adapter import build_company
from app.schemas import (
    CreditLimitRequest,
    CreditLimitResponse,
    LimitModelTrace,
    RatingAdjustment,
    RatingComponent,
    RatingResponse,
    StatementPayload,
)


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


def compute_rating(payload: StatementPayload) -> RatingResponse:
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


def compute_limit(payload: CreditLimitRequest) -> CreditLimitResponse:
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
