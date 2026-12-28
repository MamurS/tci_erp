"""Recommended credit limit: how much ONE supplier may safely be owed.

Until 0.4 the limit was a share of the buyer's own RECEIVABLES (what others owe
the buyer), and the cautious model beside it was ignored whenever the first gave
anything. Since 0.5 the limit answers a credit insurer's question - what the
buyer owes its suppliers and what it could lose without failing to pay - and is
the SMALLEST of three figures:

* ``equity_capacity``   share of tangible equity (equity - intangibles);
* ``payables_capacity`` share of what the buyer owes its suppliers. Payables
  above ``max_payable_days`` of purchases do not count: paying late must not
  raise a limit. Unknown payables are taken as ``default_payable_days`` of
  purchases;
* ``grade_ceiling``     an amount in USD no company of that score exceeds.

The shares and the ceiling fall SMOOTHLY with the score (`LimitConfig.anchors`,
straight lines between points), so one point of score never moves the limit from
a large sum to nothing.

What the score does not see, or sees too weakly, then reduces the result
(`LimitReduction`): a loss, a profit or revenue that collapsed, equity that
melted, statements nobody audited, a free-zone company whose owners we do not
know. The factors multiply, never below ``reduction_floor``.

No limit at all: score worse than 75, equity zero, negative, unknown or below 1%
of the balance sheet, or a result under the minimum ticket.

The figures are underwriting judgement, not a fit: README.md, «Credit limit».
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from math import floor, log10

from credit_engine.models import LimitFacts, LimitModelResult, LimitReduction, LimitResult

Ratios = dict[str, float | None]


@dataclass(frozen=True)
class LimitAnchor:
    """What a buyer of exactly this score may be granted."""

    score: float
    equity_share: float
    payables_share: float
    ceiling_usd: float


@dataclass(frozen=True)
class LimitConfig:
    anchors: tuple[LimitAnchor, ...] = (
        LimitAnchor(30.0, 0.18, 0.22, 12_000_000),
        LimitAnchor(38.0, 0.15, 0.18, 10_000_000),
        LimitAnchor(46.0, 0.12, 0.15, 7_000_000),
        LimitAnchor(55.0, 0.09, 0.11, 4_000_000),
        LimitAnchor(65.0, 0.04, 0.05, 1_000_000),
        LimitAnchor(75.0, 0.015, 0.02, 300_000),
    )
    min_limit_usd: float = 5_000.0
    default_payable_days: float = 45.0
    max_payable_days: float = 60.0
    no_credit_rating_threshold: float = 75.0
    min_equity_ratio: float = 0.01

    loss_factor: float = 0.5
    profit_fall: float = 0.5
    profit_fall_factor: float = 0.8
    revenue_fall: float = 0.2
    revenue_fall_factor: float = 0.85
    equity_ratio_fall: float = 0.1
    equity_ratio_fall_factor: float = 0.85
    unaudited_factor: float = 0.8
    free_zone_factor: float = 0.7
    reduction_floor: float = 0.35


def round_limit(value: float) -> float:
    """Down to two significant digits: 128,600 -> 120,000. A recommendation is
    not known to the last thousand, and rounding never raises it."""
    if value < 1:
        return 0.0
    magnitude = 10 ** max(0, floor(log10(value)) - 1)
    return float(floor(value / magnitude) * magnitude)


def anchor_at(score: float, config: LimitConfig) -> LimitAnchor:
    """The anchor of a score, on straight lines between the given ones."""
    points = config.anchors
    if score <= points[0].score:
        return LimitAnchor(
            score, points[0].equity_share, points[0].payables_share, points[0].ceiling_usd
        )
    for left, right in zip(points, points[1:], strict=False):
        if score <= right.score:
            w = (score - left.score) / (right.score - left.score)

            def between(a: float, b: float, w: float = w) -> float:
                return a + (b - a) * w

            return LimitAnchor(
                score,
                between(left.equity_share, right.equity_share),
                between(left.payables_share, right.payables_share),
                between(left.ceiling_usd, right.ceiling_usd),
            )
    last = points[-1]
    return LimitAnchor(score, last.equity_share, last.payables_share, last.ceiling_usd)


def limit_score(score: float, effective: float, config: LimitConfig | None = None) -> float:
    """The score the limit is computed on after the risk context.

    A weak sector or country lowers the limit but does not alone reduce it to
    nothing: a buyer whose own figures are creditable falls at most to the last
    creditable score. Cover the insurer does not want at all is refused by the
    sanctions and cover rules, not by this formula."""
    worst = (config or LimitConfig()).no_credit_rating_threshold
    return min(effective, worst) if score <= worst else effective


def _supplier_debt(ratios: Ratios, config: LimitConfig) -> tuple[float | None, list[str]]:
    """(what the buyer owes its suppliers, as far as it counts; remarks)"""
    payables = ratios.get("accounts_payable")
    payables = abs(payables) if payables else None
    per_day = ratios.get("purchases_per_day")
    if payables is None:
        if not per_day:
            return None, ["trade payables and purchases unknown - equity alone decides"]
        return (
            per_day * config.default_payable_days,
            [f"trade payables unknown - {config.default_payable_days:.0f} days of purchases used"],
        )
    if per_day and payables > per_day * config.max_payable_days:
        return (
            per_day * config.max_payable_days,
            [f"trade payables counted up to {config.max_payable_days:.0f} days of purchases"],
        )
    return payables, []


def _reductions(
    history: Sequence[Ratios], facts: LimitFacts, config: LimitConfig
) -> list[LimitReduction]:
    """What the latest figures and our own knowledge take off the limit. Trends
    compare the latest period with the EARLIEST held (at most three), so a fall
    is not forgotten after one flat year."""
    now = history[-1]
    before = history[-3:][0] if len(history) > 1 else None
    found: list[LimitReduction] = []

    def add(code: str, factor: float) -> None:
        found.append(LimitReduction(code=code, factor=factor))

    profit = now.get("net_profit")
    if profit is not None and profit < 0:
        add("loss", config.loss_factor)
    if before is not None:
        old_profit = before.get("net_profit")
        if (
            profit is not None
            and profit >= 0
            and old_profit is not None
            and old_profit > 0
            and profit <= old_profit * (1 - config.profit_fall)
        ):
            add("profit_fell", config.profit_fall_factor)
        revenue, old_revenue = now.get("revenue"), before.get("revenue")
        if revenue is not None and old_revenue and revenue <= old_revenue * (
            1 - config.revenue_fall
        ):
            add("revenue_fell", config.revenue_fall_factor)
        share, old_share = now.get("equity_ratio"), before.get("equity_ratio")
        if (
            share is not None
            and old_share is not None
            and old_share - share >= config.equity_ratio_fall - 1e-9
        ):
            add("equity_melted", config.equity_ratio_fall_factor)
    if facts.audited is False:
        add("unaudited", config.unaudited_factor)
    if facts.free_zone and not facts.owners_known:
        add("free_zone", config.free_zone_factor)
    return found


def calculate_limit(
    rating: float | None,
    ratios: Ratios,
    currency: str,
    exchange_rate_usd: float,
    config: LimitConfig | None = None,
    *,
    history: Sequence[Ratios] | None = None,
    facts: LimitFacts | None = None,
) -> LimitResult:
    """``rating`` is the score to compute on (`limit_score`); ``history`` the
    ratios of every period, oldest first, the latest one being ``ratios``."""
    config = config or LimitConfig()
    models: list[LimitModelResult] = []

    def nothing(reason: str) -> LimitResult:
        return LimitResult(
            recommended_limit=0.0,
            currency=currency,
            model_used="none",
            models=models,
            reasons=[reason],
        )

    if rating is None:
        return nothing("rating not computable - no credit limit can be recommended")
    if rating > config.no_credit_rating_threshold:
        return nothing(f"rating {rating:.0f} is worse than {config.no_credit_rating_threshold:.0f}")
    equity = ratios.get("equity")
    if equity is None:
        return nothing("equity is unknown")
    if equity <= 0:
        return nothing("equity is zero or negative")
    equity_ratio = ratios.get("equity_ratio")
    if equity_ratio is not None and equity_ratio < config.min_equity_ratio:
        return nothing("equity ratio below 1% of the balance sheet")

    anchor = anchor_at(rating, config)
    remarks: list[str] = []

    intangibles = ratios.get("intangible_assets")
    if intangibles is None:
        remarks.append("intangible assets unknown - assumed 0")
    tangible = max(0.0, equity - abs(intangibles or 0.0))
    if tangible == 0:
        return nothing("tangible equity is zero or negative")
    models.append(
        LimitModelResult(
            model="equity_capacity",
            limit=tangible * anchor.equity_share,
            currency=currency,
            components={"material_capital": tangible, "share": anchor.equity_share},
            reasons=[],
        )
    )

    debt, debt_remarks = _supplier_debt(ratios, config)
    remarks += debt_remarks
    if debt is not None:
        models.append(
            LimitModelResult(
                model="payables_capacity",
                limit=debt * anchor.payables_share,
                currency=currency,
                components={"supplier_debt": debt, "share": anchor.payables_share},
                reasons=[],
            )
        )
    models.append(
        LimitModelResult(
            model="grade_ceiling",
            limit=anchor.ceiling_usd * exchange_rate_usd,
            currency=currency,
            components={"ceiling_usd": anchor.ceiling_usd},
            reasons=[],
        )
    )

    chosen = min(models, key=lambda m: m.limit)
    reductions = _reductions(history or [ratios], facts or LimitFacts(), config)
    factor = 1.0
    for reduction in reductions:
        factor *= reduction.factor
    factor = max(factor, config.reduction_floor)
    limit = chosen.limit * factor

    if limit < config.min_limit_usd * exchange_rate_usd:
        return LimitResult(
            recommended_limit=0.0,
            currency=currency,
            model_used=chosen.model,
            models=models,
            reasons=[
                f"calculated limit is below the minimum ticket "
                f"({config.min_limit_usd:,.0f} USD equivalent)"
            ],
            reductions=reductions,
            reduction_factor=factor,
        )
    return LimitResult(
        recommended_limit=round_limit(limit),
        currency=currency,
        model_used=chosen.model,
        models=models,
        reasons=remarks,
        reductions=reductions,
        reduction_factor=factor,
    )
