/** The dashboard's greeting and its grade axis, as pure rules. */

import { GRADE_CODES } from '../lib/gradeCatalogue'

export type DayPart = 'morning' | 'day' | 'evening'

/** Greeting by the hour in Tashkent, where the users are. */
export function dayPart(now: Date): DayPart {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Tashkent' }).format(now),
  )
  if (hour >= 5 && hour < 12) return 'morning'
  if (hour >= 12 && hour < 18) return 'day'
  return 'evening'
}

/** The grade scale, best first (credit_engine's A1 … D3). */
export const MIX_GRADES = GRADE_CODES

/** How many rated companies sit in each grade of the scale — every grade
 * listed, zero included, so the bars always read against the same axis.
 * A code outside the scale is not counted. */
export function gradeMix(grades: Iterable<string>): { grade: (typeof MIX_GRADES)[number]; count: number }[] {
  const counts = new Map<string, number>(MIX_GRADES.map((g) => [g, 0]))
  for (const raw of grades) {
    const g = raw.trim()
    if (counts.has(g)) counts.set(g, (counts.get(g) ?? 0) + 1)
  }
  return MIX_GRADES.map((grade) => ({ grade, count: counts.get(grade) ?? 0 }))
}

/** Exposure in UZS per grade of the scale (the same axis as gradeMix): each
 * buyer's in-force exposure (tci.v_buyer_exposure) under its latest grade.
 * Exposure of buyers with no grade is returned apart, never dropped. */
export function gradeExposure(
  grades: ReadonlyMap<string, string>,
  exposures: Iterable<{ entity_id: string; exposure_uzs: number | string | null }>,
): { rows: { grade: (typeof MIX_GRADES)[number]; amount: number }[]; unrated: number } {
  const sums = new Map<string, number>(MIX_GRADES.map((g) => [g, 0]))
  let unrated = 0
  for (const row of exposures) {
    const amount = Number(row.exposure_uzs ?? 0)
    if (!Number.isFinite(amount) || amount <= 0) continue
    const raw = grades.get(row.entity_id)?.trim()
    const key = raw && sums.has(raw) ? raw : null
    if (key) sums.set(key, (sums.get(key) ?? 0) + amount)
    else unrated += amount
  }
  return { rows: MIX_GRADES.map((grade) => ({ grade, amount: sums.get(grade) ?? 0 })), unrated }
}
