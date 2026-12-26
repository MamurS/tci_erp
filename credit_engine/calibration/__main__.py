"""Measure the rating model on companies whose fate is known.

    uv run python -m calibration --us us.csv --polish folder --own corpus.csv

Prints Markdown. Changes nothing: moving a table is a decision (README.md).
"""

from __future__ import annotations

import argparse
from collections.abc import Iterable
from itertools import chain
from multiprocessing import Pool
from pathlib import Path

from calibration import corpus, metrics
from credit_engine import __version__
from credit_engine.models import CompanyFinancials
from credit_engine.ratios import build_ratio_reports
from credit_engine.scoring.calculator import FactorInputs, calculate_rating

Result = tuple[str, bool, float, str, dict[str, float]]


def rate(case: corpus.Case) -> Result | None:
    company = CompanyFinancials(
        age_years=case.age_years, exchange_rate_usd=case.usd_rate, periods=case.periods
    )
    latest = build_ratio_reports(company)[-1]
    rating = calculate_rating(
        company, FactorInputs(latest.ratios, latest.dynamics, case.age_years, case.usd_rate)
    )
    if rating.score is None or rating.grade is None:
        return None
    factors = {
        f.factor: f.score for f in rating.factors if f.value is not None and f.score is not None
    }
    return case.sample, case.failed, rating.score, rating.grade, factors


def _figure(value: float | None, percent: bool = False) -> str:
    if value is None:
        return "—"
    return f"{100 * value:.2f}%" if percent else f"{value:.3f}"


def report(results: Iterable[Result | None]) -> str:
    samples: dict[str, list[Result]] = {}
    for result in results:
        if result:
            samples.setdefault(result[0], []).append(result)
    lines = [f"# Rating model {__version__} against known outcomes", ""]
    lines += ["| Sample | Company-years | Failures | AUC | KS |", "|---|---:|---:|---:|---:|"]
    for name, rows in sorted(samples.items()):
        scores, failed = [r[2] for r in rows], [r[1] for r in rows]
        lines.append(
            f"| {name} | {len(rows)} | {sum(failed)} "
            f"| {_figure(metrics.auc(scores, failed))} | {_figure(metrics.ks(scores, failed))} |"
        )
    for name, rows in sorted(samples.items()):
        failed = [r[1] for r in rows]
        table = metrics.by_grade([r[3] for r in rows], failed)
        lines += ["", f"## {name}", "", "| Grade | Share | Failures | Failure rate | 95% |"]
        lines.append("|---|---:|---:|---:|---|")
        lines += [
            f"| {g.grade} | {100 * g.share:.1f}% | {g.failures} | {_figure(g.rate, True)} "
            f"| {100 * g.low:.2f}–{100 * g.high:.2f}% |"
            for g in table
            if g.count
        ]
        for better, worse in metrics.inversions(table):
            lines.append(f"\n**{better} failed more often than {worse}.**")
        lines += ["", "| Factor | Known for | AUC alone |", "|---|---:|---:|"]
        for factor in sorted({f for r in rows for f in r[4]}):
            known = [r for r in rows if factor in r[4]]
            value = metrics.auc([r[4][factor] for r in known], [r[1] for r in known])
            lines.append(f"| {factor} | {100 * len(known) / len(rows):.0f}% | {_figure(value)} |")
    return "\n".join(lines) + "\n"


def main() -> None:
    parser = argparse.ArgumentParser(prog="calibration", description=__doc__)
    parser.add_argument("--us", type=Path, help="american_bankruptcy_dataset.csv")
    parser.add_argument("--polish", type=Path, help="folder with 1year.arff … 5year.arff")
    parser.add_argument("--own", type=Path, help="our corpus (export.sql)")
    args = parser.parse_args()
    sources = [
        loader(path)
        for loader, path in (
            (corpus.own, args.own),
            (corpus.us, args.us),
            (corpus.polish, args.polish),
        )
        if path
    ]
    if not sources:
        parser.error("name at least one corpus")
    with Pool() as pool:
        print(report(pool.imap(rate, chain.from_iterable(sources), chunksize=500)), end="")


if __name__ == "__main__":
    main()
