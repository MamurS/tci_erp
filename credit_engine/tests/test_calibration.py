"""The calibration tool (calibration/) and what 0.4.0 promises of the scale."""

from __future__ import annotations

from pathlib import Path

import pytest

from calibration import corpus, metrics
from calibration.__main__ import rate, report
from credit_engine import CompanyFinancials, assess
from credit_engine.models import FinancialPeriod
from credit_engine.scoring import tables

HEADER = (
    "company,year,failed_12m,age_years,usd_rate,total_assets,current_assets,equity,"
    "long_term_debt,current_liabilities,revenue,operating_profit,net_profit"
)


def write_corpus(folder: Path) -> Path:
    """Twenty sound companies and ten that fail, two years each."""
    lines = [HEADER]
    for i in range(30):
        bad = i >= 20
        for year in (2023, 2024):
            outcome = "" if year == 2023 else str(int(bad))
            equity, current, profit = (5, 30, -8) if bad else (60, 55, 9 + i % 3)
            lines.append(
                f"c{i},{year},{outcome},9,1,100000000,{current}000000,{equity}000000,"
                f"5000000,{45 if bad else 25}000000,120000000,{profit}000000,{profit}000000"
            )
    path = folder / "own.csv"
    path.write_text("\n".join(lines) + "\n")
    return path


class TestMetrics:
    def test_auc(self) -> None:
        assert metrics.auc([1, 2, 3, 4], [False, False, True, True]) == 1.0
        assert metrics.auc([4, 3, 2, 1], [False, False, True, True]) == 0.0
        assert metrics.auc([5, 5, 5, 5], [False, True, False, True]) == 0.5
        assert metrics.auc([1, 2], [False, False]) is None

    def test_ks(self) -> None:
        assert metrics.ks([1, 2, 3, 4], [False, False, True, True]) == 1.0
        assert metrics.ks([5, 5], [False, True]) == 0.0

    def test_interval_of_few_failures_is_wide(self) -> None:
        low, high = metrics.interval(1, 10)
        assert low < 0.02 and high > 0.4
        assert metrics.interval(0, 0) == (0.0, 1.0)

    def test_inversions_need_more_than_chance(self) -> None:
        few = metrics.by_grade(["A1"] * 10 + ["B1"] * 10, [True] + [False] * 19)
        assert metrics.inversions(few) == []
        many = metrics.by_grade(["A1"] * 500 + ["B1"] * 500, [True] * 100 + [False] * 900)
        assert metrics.inversions(many) == [("A1", "B1")]


class TestOwnCorpus:
    def test_scores_the_corpus_with_the_real_engine(self, tmp_path: Path) -> None:
        cases = list(corpus.own(write_corpus(tmp_path)))
        assert len(cases) == 30  # a year without an outcome only feeds the dynamics
        assert all(len(c.periods) == 2 for c in cases)
        assert sum(c.failed for c in cases) == 10
        text = report(map(rate, cases))
        assert "| own | 30 | 10 | 1.000 | 1.000 |" in text

    def test_unknown_columns_are_refused(self, tmp_path: Path) -> None:
        path = tmp_path / "bad.csv"
        path.write_text("company,year,failed_12m,turnover\nc,2024,0,5\n")
        with pytest.raises(ValueError, match="turnover"):
            list(corpus.own(path))

    def test_export_names_the_columns_the_loader_reads(self) -> None:
        sql = (Path(corpus.__file__).parent / "export.sql").read_text()
        for column in ("company", "year", "failed_12m", "age_years", "usd_rate", "net_profit"):
            assert f" as {column}" in sql
        assert "not is_demo" in sql


class TestScale:
    def test_the_best_grade_can_be_reached(self) -> None:
        """Until 0.4.0 it could not: the best possible score was about 20."""

        def period(year: int, size: float) -> FinancialPeriod:
            return FinancialPeriod(
                year=year, total_assets=900e6 * size, current_assets=600e6 * size,
                inventories=20e6, accounts_receivable=90e6, accounts_payable=30e6,
                equity=780e6 * size, long_term_debt=0, short_term_debt=0,
                current_liabilities=110e6, revenue=1_500e6 * size, cost_of_sales=900e6 * size,
                operating_profit=400e6 * size, interest_expenses=1e6,
                profit_before_tax=399e6 * size, net_profit=320e6 * size,
            )  # fmt: skip

        company = CompanyFinancials(age_years=25, periods=[period(2024, 1), period(2025, 1.2)])
        assert assess(company).rating.grade == "A1"

    def test_no_table_ends_on_its_best_score_for_explosive_growth(self) -> None:
        for table in (tables.REVENUE_DYNAMIC, tables.TOTAL_ASSETS_DYNAMIC):
            assert table.score(3.0)[0] > table.score(0.3)[0]

    def test_a_better_grade_never_gets_a_smaller_coefficient(self) -> None:
        coefficients = [band.risk_coefficient for band in tables.GRADE_BANDS]
        assert coefficients == sorted(coefficients, reverse=True)
