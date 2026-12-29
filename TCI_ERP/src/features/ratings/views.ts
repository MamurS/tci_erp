/**
 * «Кредитные рейтинги» (0122): the credit analyst's own section — the buyers
 * to rate, every grade in force, the auto decision thresholds and what was
 * decided within them.
 */

export const RATING_VIEWS = ['work', 'register', 'adt', 'auto'] as const
export type RatingView = (typeof RATING_VIEWS)[number]

export function parseRatingView(value: string | null | undefined): RatingView {
  return (RATING_VIEWS as readonly string[]).includes(value ?? '') ? (value as RatingView) : 'work'
}

/** Where the work on one buyer is done: the rating tab of its card, with the
 * form already open. */
export const RATE_ACTION = 'rate'
export const ADT_ACTION = 'adt'
export function ratePath(entityId: string): string {
  return `/entities/${entityId}?tab=rating&action=${RATE_ACTION}`
}
export function adtPath(entityId: string): string {
  return `/entities/${entityId}?tab=rating&focus=adt&action=${ADT_ACTION}`
}

export interface CurrentRating {
  entity_id: string
  buyer_name: string
  buyer_country: string | null
  assessment_id: string
  grade: string
  engine_grade: string | null
  source: 'engine' | 'manual'
  score: number | null
  /** The score that goes with the grade in force (0154). */
  grade_score: number | string | null
  rated_at: string
  confirmed_at: string | null
  group_capped: boolean
  limits_in_force: number
}

export interface LiveAdtRow {
  id: string
  entity_id: string
  buyer_name: string
  buyer_country: string | null
  status: 'active' | 'suspended'
  max_amount: number | string
  currency_code: string
  total_count: number
  used: number
  grade_band: string
  suspended_reason: string | null
  set_at: string
  grade: string | null
}

/** Suspended or used up: the buyer needs a new threshold. */
export function adtNeedsWork(row: Pick<LiveAdtRow, 'status' | 'used' | 'total_count'>): boolean {
  return row.status === 'suspended' || row.used >= row.total_count
}

/** Those that need work first, then by name. */
export function sortAdts(rows: readonly LiveAdtRow[]): LiveAdtRow[] {
  return [...rows].sort(
    (a, b) => Number(adtNeedsWork(b)) - Number(adtNeedsWork(a)) || a.buyer_name.localeCompare(b.buyer_name),
  )
}
