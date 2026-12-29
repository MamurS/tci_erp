/** The score (0–100, lower is better) shown beside a grade: «B2 · 43». */

export interface ScoredGrade {
  rating_grade: string
  engine_grade: string | null
  rating_score: number | string | null
  calculation_trace?: { rating?: { effective_score?: number | null } } | null
}

/** The score that belongs to the grade in force: the one placed in its interval
 * after the country and the sector, else the financials'. A grade a person set,
 * or the group's cap, has none (v_current_ratings.grade_score, 0154). */
export function scoreOf(a: ScoredGrade | null | undefined): number | null {
  if (!a || a.rating_grade !== a.engine_grade) return null
  const score = a.calculation_trace?.rating?.effective_score ?? a.rating_score
  return score === null || score === '' ? null : Number(score)
}

export function gradeText(grade: string, score: number | null | undefined): string {
  return score === null || score === undefined ? grade : `${grade} · ${Math.round(score)}`
}
