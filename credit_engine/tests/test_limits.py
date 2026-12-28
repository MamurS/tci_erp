"""Credit limit: the smallest of three capacities, then the reductions."""

from __future__ import annotations

from itertools import pairwise

import pytest

from credit_engine import CompanyFinancials, FinancialPeriod, LimitFacts, assess
from credit_engine.limits import LimitConfig, anchor_at, calculate_limit, limit_score, round_limit
from credit_engine.models import LimitResult
from credit_engine.ratios import compute_period_ratios
from tests.conftest import make_period

Ratios = dict[str, float | None]


def ratios(**overrides: float | None) -> Ratios:
    return compute_period_ratios(make_period(2025, **overrides))


def limit(
    score: float | None = 42.0,
    r: Ratios | None = None,
    *,
    before: Ratios | None = None,
    facts: LimitFacts | None = None,
    config: LimitConfig | None = None,
) -> LimitResult:
    now = r or ratios()
    history = [before, now] if before else [now]
    return calculate_limit(score, now, "USD", 1.0, config, history=history, facts=facts)


def capacity(result: LimitResult, model: str) -> float:
    return next(m.limit for m in result.models if m.model == model)


def codes(result: LimitResult) -> list[str]:
    return [r.code for r in result.reductions]


class TestRoundLimit:
    def test_down_to_two_digits(self) -> None:
        assert round_limit(128_600) == 120_000
        assert round_limit(1_999_999) == 1_900_000
        assert round_limit(87) == 87

    def test_nothing(self) -> None:
        assert round_limit(0) == 0
        assert round_limit(-100) == 0


class TestCapacities:
    def test_the_smallest_decides(self) -> None:
        for r in (ratios(), ratios(accounts_payable=100_000), ratios(equity=2_000_000)):
            result = limit(r=r)
            assert capacity(result, result.model_used) == min(m.limit for m in result.models)
        assert limit(r=ratios(accounts_payable=100_000)).model_used == "payables_capacity"

    def test_intangibles_are_not_a_cushion(self) -> None:
        r = ratios()
        result = limit(r=r)
        tangible = (r["equity"] or 0) - (r["intangible_assets"] or 0)
        share = anchor_at(42.0, LimitConfig()).equity_share
        assert capacity(result, "equity_capacity") == pytest.approx(tangible * share)
        assert limit(r=ratios(intangible_assets=25_000_000)).recommended_limit == 0

    def test_a_weaker_score_never_raises_it(self) -> None:
        for r in (ratios(), ratios(accounts_payable=100_000_000, equity=900_000_000)):
            found = [limit(float(s), r).recommended_limit for s in range(1, 76)]
            assert all(a >= b for a, b in pairwise(found))

    def test_no_cliff_between_two_scores(self) -> None:
        config = LimitConfig()
        for tenth in range(300, 750):
            a, b = anchor_at(tenth / 10, config), anchor_at((tenth + 1) / 10, config)
            assert b.equity_share > a.equity_share * 0.96
            assert b.ceiling_usd > a.ceiling_usd * 0.96

    def test_paying_late_does_not_raise_it(self) -> None:
        per_day = ratios()["purchases_per_day"] or 0
        big = {"equity": 900_000_000.0}
        at_cap = limit(r=ratios(accounts_payable=per_day * 60, **big))
        late = limit(r=ratios(accounts_payable=per_day * 150, **big))
        assert late.recommended_limit == at_cap.recommended_limit > 0
        assert any("60 days" in reason for reason in late.reasons)

    def test_unknown_payables_are_estimated_from_purchases(self) -> None:
        result = limit(r=ratios(accounts_payable=None))
        assert any("45 days" in reason for reason in result.reasons)
        nothing_known = limit(r=ratios(accounts_payable=None, cost_of_sales=None))
        assert "payables_capacity" not in [m.model for m in nothing_known.models]
        assert any("equity alone" in reason for reason in nothing_known.reasons)

    def test_the_ceiling_is_in_usd(self) -> None:
        r = ratios(equity=9e12, accounts_payable=9e12, cost_of_sales=9e13)
        result = calculate_limit(55.0, r, "UZS", 12_500.0)
        assert result.model_used == "grade_ceiling"
        assert result.recommended_limit == 4_000_000 * 12_500


class TestReductions:
    def test_none_for_a_steady_buyer(self) -> None:
        result = limit(before=ratios())
        assert result.reductions == [] and result.reduction_factor == 1.0

    def test_loss_and_falls(self) -> None:
        before = ratios()
        profit, revenue = before["net_profit"] or 0, before["revenue"] or 0
        assert codes(limit(r=ratios(net_profit=-1.0), before=before)) == ["loss"]
        assert codes(limit(r=ratios(net_profit=profit * 0.5), before=before)) == ["profit_fell"]
        assert codes(limit(r=ratios(net_profit=profit * 0.51), before=before)) == []
        assert "revenue_fell" in codes(limit(r=ratios(revenue=revenue * 0.8), before=before))

    def test_melted_equity(self) -> None:
        strong = dict(ratios(), equity_ratio=0.42)
        now = dict(ratios(), equity_ratio=0.30)
        assert codes(limit(r=now, before=strong)) == ["equity_melted"]
        assert codes(limit(r=dict(now, equity_ratio=0.34), before=strong)) == []

    def test_what_we_know(self) -> None:
        assert codes(limit(facts=LimitFacts(audited=False))) == ["unaudited"]
        assert codes(limit(facts=LimitFacts(audited=None))) == []  # not known: not held against
        assert codes(limit(facts=LimitFacts(free_zone=True))) == ["free_zone"]
        assert codes(limit(facts=LimitFacts(free_zone=True, owners_known=True))) == []

    def test_never_below_the_floor(self) -> None:
        worst = limit(
            r=dict(ratios(net_profit=-1.0, revenue=1_000_000.0), equity_ratio=0.2),
            before=dict(ratios(), equity_ratio=0.6),
            facts=LimitFacts(audited=False, free_zone=True),
        )
        assert len(worst.reductions) == 5
        assert worst.reduction_factor == LimitConfig().reduction_floor


class TestNoLimit:
    @pytest.mark.parametrize(
        ("score", "overrides", "reason"),
        [
            (80.0, {}, "worse than"),
            (30.0, {"equity": -1_000_000}, "zero or negative"),
            (30.0, {"equity": None}, "equity is unknown"),
            (30.0, {"equity": 100_000}, "below 1%"),
            (None, {}, "not computable"),
        ],
    )
    def test_hard_zeros(
        self, score: float | None, overrides: dict[str, float | None], reason: str
    ) -> None:
        result = limit(score, ratios(**overrides))
        assert result.recommended_limit == 0
        assert reason in result.reasons[0]

    def test_below_the_minimum_ticket(self) -> None:
        result = limit(config=LimitConfig(min_limit_usd=100_000_000.0))
        assert result.recommended_limit == 0
        assert "minimum ticket" in result.reasons[0]


def test_sector_alone_stops_at_the_last_creditable_score() -> None:
    assert limit_score(66.0, 77.0) == 75.0
    assert limit_score(66.0, 71.0) == 71.0
    assert limit_score(80.0, 74.0) == 74.0  # a good sector may lift a D
    assert limit_score(80.0, 85.0) == 85.0


def test_weak_free_zone_trader() -> None:
    """The case that showed the old formula wrong (demo buyer, 2026-12-28): C2,
    profit down 77%, equity 42% -> 30% of assets, unaudited, owners unknown.
    0.4 recommended 1,540,000 USD."""

    def year(y: int, **amounts: float) -> FinancialPeriod:
        return FinancialPeriod(year=y, **{k: v * 1000 for k, v in amounts.items()})

    trader = CompanyFinancials(
        currency="USD",
        age_years=12,
        exchange_rate_usd=1.0,
        periods=[
            year(2023, total_assets=58_900, equity=24_738, intangible_assets=3_257, cash=4_712,
                 inventories=11_556, accounts_receivable=14_315, current_assets=31_761,
                 long_term_debt=12_880, short_term_debt=9_596, accounts_payable=8_667,
                 current_liabilities=19_851, revenue=95_000, cost_of_sales=70_300,
                 gross_profit=24_700, operating_profit=11_400, interest_expenses=2_023,
                 profit_before_tax=9_377, net_profit=7_970),
            year(2025, total_assets=61_280, equity=18_384, intangible_assets=2_615, cash=3_064,
                 inventories=16_247, accounts_receivable=18_955, current_assets=39_492,
                 long_term_debt=10_172, short_term_debt=17_151, accounts_payable=11_915,
                 current_liabilities=31_594, revenue=98_838, cost_of_sales=79_070,
                 gross_profit=19_768, operating_profit=5_437, interest_expenses=3_279,
                 profit_before_tax=2_158, net_profit=1_834),
        ],
    )  # fmt: skip
    result = assess(trader, limit_facts=LimitFacts(audited=False, free_zone=True))
    assert result.rating.grade == "C2"
    assert codes(result.limit) == ["profit_fell", "equity_melted", "unaudited", "free_zone"]
    assert 50_000 < result.limit.recommended_limit < 400_000
