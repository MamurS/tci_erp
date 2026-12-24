/**
 * The limit decision form's own arithmetic — pure module: the amounts offered
 * for one press, the validity presets, and the standard conditions. All of it
 * only fills a field the underwriter may still change.
 */

import type { ConditionType } from './types'

export interface QuickAmount {
  key: 'recommended' | 'current' | 'share'
  /** Per cent of the requested amount, for `share`. */
  pct?: number
  amount: number
}

const SHARES = [75, 50, 25] as const

/** What a PARTIAL approval may be set to with one press: the recommended
 * limit and the one in force when they are below the amount asked for, then
 * shares of it. No amount twice, none at or above the request, whole units. */
export function quickAmounts(requested: number, recommended: number | null, current: number | null): QuickAmount[] {
  const out: QuickAmount[] = []
  const add = (q: QuickAmount) => {
    const amount = Math.round(q.amount)
    if (amount > 0 && amount < requested && !out.some((o) => o.amount === amount)) out.push({ ...q, amount })
  }
  if (recommended !== null) add({ key: 'recommended', amount: recommended })
  if (current !== null) add({ key: 'current', amount: current })
  for (const pct of SHARES) add({ key: 'share', pct, amount: (requested * pct) / 100 })
  return out
}

/** A commercial change of the limit in force with one press, down and up. */
export function shareChanges(current: number | null): { pct: number; amount: number }[] {
  if (current === null || !(current > 0)) return []
  return [-25, -10, 10, 25].map((pct) => ({ pct, amount: Math.round((current * (100 + pct)) / 100) }))
}

/** Months of validity offered for one press; 0 = until review (no end). */
export const VALIDITY_MONTHS = [0, 3, 6, 12] as const

/** The last day of `months` months of cover from `from` (YYYY-MM-DD): the
 * day before the same day of the month, a shorter month ending on its last. */
export function validityEnd(from: string, months: number): string {
  if (months === 0 || !/^\d{4}-\d{2}-\d{2}$/.test(from)) return ''
  const [y, m, d] = from.split('-').map(Number)
  const lastDay = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate()
  const end = new Date(Date.UTC(y, m - 1 + months, d > lastDay ? lastDay + 1 : d))
  end.setUTCDate(end.getUTCDate() - 1)
  return end.toISOString().slice(0, 10)
}

/** The preset the two dates amount to, or null for dates typed by hand. */
export function validityPreset(from: string, until: string): number | null {
  if (until === '') return 0
  return VALIDITY_MONTHS.find((n) => n > 0 && validityEnd(from, n) === until) ?? null
}

/** Conditions asked for most often; the words are limits.decide.templates. */
export const CONDITION_TEMPLATES: readonly { key: string; type: ConditionType }[] = [
  { key: 'parentGuarantee', type: 'security' },
  { key: 'bankGuarantee', type: 'security' },
  { key: 'quarterlyStatements', type: 'reporting' },
  { key: 'freshStatements', type: 'reporting' },
  { key: 'noOverdue', type: 'payment_terms' },
]
