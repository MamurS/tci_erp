/** The number of a grade, 1 (best) to 10, with its tenth: how near it stands to
 * the next one. Written after the grade everywhere: «B2 · 4.6». The database
 * keeps it on every rating (credit_assessments.grade_number, 0155); `gradeNumber`
 * mirrors tci.grade_number for what is not stored yet. */

import { GRADE_CODES, isGradeCode } from './gradeCatalogue'
import { GRADE_UPPER } from './ratingScale'

/** The whole number of a grade: A1 = 1 … D3 = 10; 0 for anything else. */
export function gradePlace(grade: string): number {
  return (GRADE_CODES as readonly string[]).indexOf(grade) + 1
}

/** The numbers a grade covers, a half belonging to the worse one: B2 «4.5–5.4». */
export function numberRange(grade: string): string {
  const n = gradePlace(grade)
  if (n === 0) return ''
  return `${(n === 1 ? 1 : n - 0.5).toFixed(1)}–${n === 10 ? '10' : (n + 0.4).toFixed(1)}`
}

const tenth = (x: number) => Math.round((x + 1e-9) * 10) / 10

/** tci.grade_number: the average where it gives this grade, else the score's
 * place inside the grade's interval, else the whole number. */
export function gradeNumber(grade: string, score: number | null = null, average: number | null = null): number | null {
  const n = gradePlace(grade)
  if (n === 0) return null
  const within = (x: number) => Math.min(Math.max(tenth(x), n - 0.5, 1), n + 0.4, 10)
  if (average !== null && Math.floor(average + 0.5 + 1e-9) === n) return tenth(within(average))
  if (score !== null && n < 10) {
    const lower = n === 1 ? 0 : GRADE_UPPER[n - 2][1]
    const place = (score - lower) / (GRADE_UPPER[n - 1][1] - lower)
    return tenth(within(n === 1 ? 1 + place / 2 : n - 0.5 + place))
  }
  return n
}

export interface NumberedGrade {
  rating_grade: string
  engine_grade: string | null
  rating_score: number | string | null
  grade_number?: number | string | null
  calculation_trace?: { rating?: { effective_score?: number | null } } | null
}

const scoreInForce = (a: NumberedGrade): number | null => {
  const score = a.calculation_trace?.rating?.effective_score ?? a.rating_score
  return score === null || score === '' ? null : Number(score)
}

/** The number of the grade in force. */
export function numberOf(a: NumberedGrade | null | undefined): number | null {
  if (!a) return null
  if (a.grade_number !== undefined && a.grade_number !== null) return Number(a.grade_number)
  return gradeNumber(a.rating_grade, a.rating_grade === a.engine_grade ? scoreInForce(a) : null)
}

/** The number of the engine's own grade, whatever a person decided after it. */
export function engineNumberOf(a: NumberedGrade): number | null {
  return a.engine_grade === null ? null : gradeNumber(a.engine_grade, scoreInForce(a))
}

export function numberText(n: number): string {
  return n >= 10 ? '10' : n.toFixed(1)
}

export function gradeText(grade: string, number: number | null | undefined): string {
  return number === null || number === undefined || !isGradeCode(grade) ? grade : `${grade} · ${numberText(number)}`
}
