/**
 * The rating scale as it is drawn: the ten grades of Allianz Trade's scale
 * (A1 exceptional … D3 bankrupt) over the 0–100 score, lower is better. The
 * bounds mirror credit_engine's GRADE_BANDS (contract-tested in
 * ratingScale.test.ts) so a report can be drawn while the service sleeps.
 *
 * Pure module: no React, fully unit-tested.
 */

import { GRADE_CODES } from './gradeCatalogue'
import type { GradeCode } from './gradeCatalogue'

/** The worst score of each grade a calculation can give. D3 is a company that
 * has failed — a fact, reached by no score. */
export const GRADE_UPPER: readonly (readonly [GradeCode, number])[] = [
  ['A1', 25],
  ['A2', 30],
  ['A3', 38],
  ['B1', 46],
  ['B2', 55],
  ['C1', 65],
  ['C2', 75],
  ['D1', 85],
  ['D2', 100],
]

/** Soft steps of the grade hues, one per grade. */
const SCALE_COLORS = [
  '#5cb89f', '#70b98a', '#8cbc78', '#aebf68', '#dcbd5d',
  '#e2aa60', '#e09566', '#df826c', '#dc7272', '#c9657c',
] as const

export function colorForGrade(code: GradeCode): string {
  return SCALE_COLORS[GRADE_CODES.indexOf(code)]
}

/** The grade a score falls in (upper bound inclusive, as in the engine). */
export function gradeForScore(score: number): GradeCode {
  return GRADE_UPPER.find(([, upper]) => score <= upper)?.[0] ?? 'D2'
}

/** Colour of an arbitrary 0–100 score: that of the grade it falls in. */
export function colorForScore(score: number): string {
  return colorForGrade(gradeForScore(score))
}

/** The calculable grades as stretches of the 0–100 bar, widths in points. */
export function scaleStretches(): { code: GradeCode; width: number; color: string }[] {
  return GRADE_UPPER.map(([code, upper], i) => ({
    code,
    width: upper - (i === 0 ? 0 : GRADE_UPPER[i - 1][1]),
    color: colorForGrade(code),
  }))
}

export function clampScore(score: number): number {
  return Math.min(100, Math.max(0, score))
}

/** Rating change vs the previous assessment. Up = worse on this scale. */
export interface ScoreChange {
  delta: number
  direction: 'better' | 'worse' | 'same'
}

export function scoreChange(current: number, previous: number | null | undefined): ScoreChange | null {
  if (previous === null || previous === undefined || !Number.isFinite(previous)) return null
  const delta = Math.round((current - previous) * 10) / 10
  if (Math.abs(delta) < 0.05) return { delta: 0, direction: 'same' }
  return { delta, direction: delta > 0 ? 'worse' : 'better' }
}
