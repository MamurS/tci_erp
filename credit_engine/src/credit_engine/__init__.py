"""Credit engine: rating, credit limit and financial analysis for TCI ERP.

The core (`assess`) is a pure domain library - no I/O, no database, no
HTTP. The AI narrative layer (`narrate`) is the single place that talks to
the Claude API. See README.md for the model methodology.
"""

from credit_engine.assessment import assess
from credit_engine.limits import LimitAnchor, LimitConfig, calculate_limit, limit_score, round_limit
from credit_engine.models import (
    CompanyFinancials,
    CourtCasesSummary,
    CreditAssessment,
    FinancialPeriod,
    LimitFacts,
    PeriodType,
    RiskAdjustmentRule,
    RiskAdjustmentTable,
    RiskContext,
)
from credit_engine.narrative import (
    AnthropicCompleter,
    NarrativeConfig,
    NarrativeUnavailableError,
    narrate,
)
from credit_engine.ratios import build_ratio_reports, comparable_history, compute_period_ratios
from credit_engine.risk_context import adjust_grade, apply_risk_context, effective_score
from credit_engine.scoring.tables import GRADE_BANDS, RatingConfig, grade_for

__all__ = [
    "GRADE_BANDS",
    "AnthropicCompleter",
    "CompanyFinancials",
    "CourtCasesSummary",
    "CreditAssessment",
    "FinancialPeriod",
    "LimitAnchor",
    "LimitConfig",
    "LimitFacts",
    "NarrativeConfig",
    "NarrativeUnavailableError",
    "PeriodType",
    "RatingConfig",
    "RiskAdjustmentRule",
    "RiskAdjustmentTable",
    "RiskContext",
    "adjust_grade",
    "apply_risk_context",
    "assess",
    "build_ratio_reports",
    "calculate_limit",
    "comparable_history",
    "compute_period_ratios",
    "effective_score",
    "grade_for",
    "limit_score",
    "narrate",
    "round_limit",
]

__version__ = "0.6.0"
