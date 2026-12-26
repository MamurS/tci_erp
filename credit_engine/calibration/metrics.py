"""How well a score separates failures, and how often each grade fails."""

from __future__ import annotations

import math
from collections import Counter
from collections.abc import Sequence
from dataclasses import dataclass

from credit_engine.scoring.tables import GRADE_BANDS


def auc(scores: Sequence[float], failed: Sequence[bool]) -> float | None:
    """The chance that a failed company scores worse (higher) than a sound one;
    ties count half. 0.5 = a coin, 1.0 = perfect. None with one class only."""
    bad = sum(failed)
    good = len(failed) - bad
    if not bad or not good:
        return None
    by_score: dict[float, list[int]] = {}
    for score, is_bad in zip(scores, failed, strict=True):
        by_score.setdefault(score, [0, 0])[is_bad] += 1
    wins = below = 0.0
    for score in sorted(by_score):
        sound, failures = by_score[score]
        wins += failures * (below + sound / 2)
        below += sound
    return wins / (bad * good)


def ks(scores: Sequence[float], failed: Sequence[bool]) -> float | None:
    """The largest gap between the two cumulative distributions."""
    bad = sum(failed)
    good = len(failed) - bad
    if not bad or not good:
        return None
    total, failures = Counter(scores), Counter(s for s, f in zip(scores, failed, strict=True) if f)
    gap = cum_bad = cum_good = 0.0
    for score in sorted(total):
        cum_bad += failures[score] / bad
        cum_good += (total[score] - failures[score]) / good
        gap = max(gap, abs(cum_good - cum_bad))
    return gap


def interval(failures: int, count: int) -> tuple[float, float]:
    """95% Wilson interval of a failure rate: a rate from three failures is
    not a rate to set anything by."""
    if count == 0:
        return 0.0, 1.0
    z = 1.96
    p = failures / count
    centre = p + z * z / (2 * count)
    margin = z * math.sqrt(p * (1 - p) / count + z * z / (4 * count * count))
    scale = 1 + z * z / count
    return max(0.0, (centre - margin) / scale), min(1.0, (centre + margin) / scale)


@dataclass(frozen=True)
class GradeRow:
    grade: str
    count: int
    share: float
    failures: int
    rate: float | None
    low: float
    high: float


def by_grade(grades: Sequence[str], failed: Sequence[bool]) -> list[GradeRow]:
    counts, failures = Counter(grades), Counter(g for g, f in zip(grades, failed, strict=True) if f)
    rows = []
    for band in GRADE_BANDS:
        count, bad = counts[band.code], failures[band.code]
        low, high = interval(bad, count)
        rows.append(
            GradeRow(
                band.code,
                count,
                count / len(grades) if grades else 0.0,
                bad,
                bad / count if count else None,
                low,
                high,
            )
        )
    return rows


def inversions(rows: Sequence[GradeRow]) -> list[tuple[str, str]]:
    """Neighbouring grades where the better one failed MORE often, beyond what
    chance explains (the intervals do not overlap)."""
    filled = [r for r in rows if r.count]
    return [(a.grade, b.grade) for a, b in zip(filled, filled[1:], strict=False) if a.low > b.high]
