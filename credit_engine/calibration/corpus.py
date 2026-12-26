"""Labelled company-years for the calibration: financials + did it fail.

Three sources, each turned into the engine's own `FinancialPeriod`, so that the
REAL model is measured and not a copy of it:

* ``own``    - our buyers (export.sql): the corpus that matters once it exists;
* ``us``     - 8,971 listed US companies 1999-2018 (absolute amounts);
* ``polish`` - Polish companies 2000-2013 (ratios, amounts rebuilt).

The public files are downloaded by hand (README.md) and never committed.
"""

from __future__ import annotations

import csv
import math
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path

from credit_engine.models import FinancialPeriod

#: Rough USD rate of the Polish sample; only the size factor reads it.
PLN_PER_USD = 3.2


@dataclass(frozen=True)
class Case:
    sample: str
    failed: bool
    periods: list[FinancialPeriod]
    age_years: float | None = None
    usd_rate: float = 1.0


def _number(text: str | None) -> float | None:
    if text is None or text.strip() in ("", "?"):
        return None
    value = float(text)
    return value if math.isfinite(value) else None


_OWN_META = {"company", "year", "failed_12m", "age_years", "usd_rate"}


def own(path: Path) -> Iterator[Case]:
    """One row per company-year; amounts in one currency per company."""
    with path.open(newline="", encoding="utf-8") as handle:
        rows = list(csv.DictReader(handle))
    known = set(FinancialPeriod.model_fields)
    unknown = {c for r in rows[:1] for c in r} - known - _OWN_META
    if unknown:
        raise ValueError(f"unknown columns: {', '.join(sorted(unknown))}")
    rows.sort(key=lambda r: (r["company"], int(r["year"])))
    previous: tuple[str, FinancialPeriod] | None = None
    for row in rows:
        period = FinancialPeriod(
            year=int(row["year"]),
            **{k: _number(v) for k, v in row.items() if k in known and k != "year"},  # type: ignore[arg-type]
        )
        before = (
            [previous[1]]
            if previous and previous[0] == row["company"] and previous[1].year == period.year - 1
            else []
        )
        previous = (row["company"], period)
        if row["failed_12m"].strip() == "":
            continue  # the outcome is not known yet
        yield Case(
            "own",
            row["failed_12m"].strip() in ("1", "true", "t"),
            [*before, period],
            _number(row.get("age_years")),
            _number(row.get("usd_rate")) or 1.0,
        )


def _us_amount(text: str) -> float:
    # The published file lost the decimal point of numbers with exactly three
    # decimals: "511267" is 511.267 (millions of USD). The accounting
    # identities (gross profit, EBITDA) hold on 99.99% of rows read this way.
    value = float(text)
    return (value if "." in text else value / 1000) * 1e6


def us(path: Path) -> Iterator[Case]:
    """The last year of a failed company is the year before its filing."""
    with path.open(newline="", encoding="utf-8") as handle:
        rows = list(csv.DictReader(handle))
    rows.sort(key=lambda r: (r["company_name"], float(r["fyear"])))
    last = {r["company_name"]: float(r["fyear"]) for r in rows}
    previous: tuple[str, FinancialPeriod] | None = None
    for row in rows:
        x = {k: _us_amount(row[k]) for k in (f"X{i}" for i in range(1, 19))}
        name, year = row["company_name"], int(float(row["fyear"]))
        period = FinancialPeriod(
            year=year,
            current_assets=x["X1"],
            total_assets=x["X2"],
            cost_of_sales=x["X3"],
            long_term_debt=x["X4"],
            operating_profit=x["X6"],
            gross_profit=x["X8"],
            inventories=x["X9"],
            current_liabilities=x["X10"],
            net_profit=x["X11"],
            accounts_receivable=x["X13"],
            equity=x["X2"] - x["X16"],
            revenue=x["X17"],
        )
        before = (
            [previous[1]]
            if previous and previous[0] == name and previous[1].year == year - 1
            else []
        )
        previous = (name, period)
        yield Case(
            "us-1999-2011" if year <= 2011 else "us-2012-2018",
            row["status_label"] == "failed" and year == last[name],
            [*before, period],
        )


def _ratio(a: float | None, b: float | None) -> float | None:
    return None if a is None or not b else a / b


def _product(a: float | None, b: float | None) -> float | None:
    return None if a is None or b is None else a * b


def polish(folder: Path) -> Iterator[Case]:
    """`5year.arff` holds statements one year before the outcome, `1year.arff` five."""
    for file_year in range(1, 6):
        horizon = 6 - file_year
        body = (folder / f"{file_year}year.arff").read_text().replace("\r", "").split("@data\n")[1]
        for line in body.strip().split("\n"):
            *cells, label = line.split(",")
            a = [None, *(_number(c) for c in cells)]
            log_assets = a[29]
            if log_assets is None:
                continue
            assets = 10**log_assets * 1000
            revenue = _product(a[9], assets)
            equity = _product(a[10], assets)
            per_day = _ratio(revenue, 365)
            current_liabilities = _product(a[62], per_day)
            operating = _product(a[42], revenue)
            finance_costs = _ratio(operating, a[27])
            if finance_costs is not None and finance_costs < 0:
                finance_costs = None
            before_tax = _product(a[7], assets)
            long_term = _product(a[59], equity)
            periods = [
                FinancialPeriod(
                    year=1,
                    total_assets=assets,
                    current_assets=_product(a[4], current_liabilities),
                    inventories=_product(a[20], per_day),
                    accounts_receivable=_product(a[44], per_day),
                    equity=equity,
                    long_term_debt=None if long_term is None else max(long_term, 0.0),
                    current_liabilities=current_liabilities,
                    revenue=revenue,
                    cost_of_sales=_ratio(_product(current_liabilities, 365), a[32]),
                    operating_profit=operating,
                    profit_before_tax=None
                    if before_tax is None
                    else before_tax - (finance_costs or 0.0),
                    interest_expenses=finance_costs,
                    net_profit=_product(a[1], assets),
                )
            ]
            previous_revenue = _ratio(revenue, a[21])
            if previous_revenue is not None and previous_revenue > 0:
                periods.insert(0, FinancialPeriod(year=0, revenue=previous_revenue))
            yield Case(
                f"polish-{horizon}y", label.strip() == "1", periods, usd_rate=PLN_PER_USD
            )
