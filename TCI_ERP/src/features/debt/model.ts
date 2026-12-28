/**
 * «Задолженность» (0135): what the buyers owe today, beside the limits. The
 * policyholder reports it; the database picks the latest report and counts
 * what is above the limit. Here are the shares, the filters and the form. Pure.
 */

import { parseAmount } from '../../components/ui/amount'
import type { PastedBuyer } from '../requests/packageRows'

/** A row of tci.client_buyer_debts(); staff get StaffDebt. */
export interface BuyerDebt {
  policy_id: string
  policy_number: string
  buyer_id: string
  buyer_name: string
  buyer_country: string
  currency_code: string
  outcome: 'approved' | 'partial' | 'declined' | 'revoked' | null
  limit_amount: number | null
  /** What the debt is measured against: the limit, or the discretionary limit
   * where there is no decision; null after a refusal or a revocation. */
  cover: number | null
  outstanding: number | null
  overdue: number | null
  as_of: string | null
  reported_via: 'portal' | 'staff' | null
  before_amount: number | null
  before_on: string | null
  over_limit: number | null
}

export interface StaffDebt extends BuyerDebt {
  policyholder_id: string
  policyholder_name: string
  request_id: string | null
  decision_id: string | null
  rate_uzs: number | null
}

export const DEBT_RULES = {
  /** A report older than this says little about today. */
  staleDays: 45,
  high: 0.8,
  low: 0.2,
} as const

export const MAX_DEBT_ROWS = 1000

export const DEBT_FILTERS = ['all', 'over', 'high', 'low', 'overdue', 'silent'] as const
export type DebtFilter = (typeof DEBT_FILTERS)[number]

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to.slice(0, 10)}T00:00:00Z`) - Date.parse(`${from.slice(0, 10)}T00:00:00Z`)) / 86_400_000)
}

/** Nothing recent is known: never reported, left out of the list, or old. */
export function isSilent(d: Pick<BuyerDebt, 'outstanding' | 'as_of'>, today: string): boolean {
  return d.outstanding === null || d.as_of === null || daysBetween(d.as_of, today) > DEBT_RULES.staleDays
}

/** Share of the cover in use; null where there is nothing to compare. */
export function usedShare(d: Pick<BuyerDebt, 'outstanding' | 'cover'>): number | null {
  if (d.outstanding === null || d.cover === null || d.cover <= 0) return null
  return d.outstanding / d.cover
}

export function matchesDebtFilter(d: BuyerDebt, filter: DebtFilter, today: string): boolean {
  const share = usedShare(d)
  switch (filter) {
    case 'all':
      return true
    case 'over':
      return (d.over_limit ?? 0) > 0
    case 'high':
      return share !== null && share >= DEBT_RULES.high && share <= 1
    case 'low':
      return d.limit_amount !== null && share !== null && share < DEBT_RULES.low
    case 'overdue':
      return (d.overdue ?? 0) > 0
    case 'silent':
      return isSilent(d, today)
  }
}

export function countDebts(rows: readonly BuyerDebt[], today: string): Record<DebtFilter, number> {
  return Object.fromEntries(
    DEBT_FILTERS.map((f) => [f, rows.filter((r) => matchesDebtFilter(r, f, today)).length]),
  ) as Record<DebtFilter, number>
}

export interface DebtTotals {
  debtUzs: number
  overdueUzs: number
  overUzs: number
  /** Limits whose debt is known, and the part of them that is used. */
  usedPct: number | null
  /** Reported rows in a currency without a rate: not in the sums. */
  missingRates: number
}

export function debtTotals(rows: readonly StaffDebt[]): DebtTotals {
  const out: DebtTotals = { debtUzs: 0, overdueUzs: 0, overUzs: 0, usedPct: null, missingRates: 0 }
  let limits = 0
  let used = 0
  for (const r of rows) {
    if (r.outstanding === null) continue
    if (r.rate_uzs === null) {
      out.missingRates++
      continue
    }
    out.debtUzs += r.outstanding * r.rate_uzs
    out.overdueUzs += (r.overdue ?? 0) * r.rate_uzs
    out.overUzs += (r.over_limit ?? 0) * r.rate_uzs
    if (r.limit_amount !== null) {
      limits += r.limit_amount * r.rate_uzs
      used += Math.min(r.outstanding, r.limit_amount) * r.rate_uzs
    }
  }
  if (limits > 0) out.usedPct = Math.round((used / limits) * 100)
  return out
}

/** The database takes no report older than this. */
export function earliestDay(today: string): string {
  return new Date(Date.parse(`${today}T00:00:00Z`) - 366 * 86_400_000).toISOString().slice(0, 10)
}

export interface BuyerDebtSummary {
  /** Reported recently, in UZS at today's rate; null when nothing was. */
  uzs: number | null
  asOf: string | null
  /** Policies where the buyer owes more than it is covered for. */
  overLimits: number
  /** Share of the limits in use, only where every limit has a fresh report. */
  usedPct: number | null
}

/** One buyer's debt on every policy, for the dossier. */
export function buyerDebtSummary(rows: readonly StaffDebt[], today: string): BuyerDebtSummary {
  const fresh = rows.filter((r) => !isSilent(r, today))
  const priced = fresh.filter((r) => r.rate_uzs !== null)
  const limits = rows.filter((r) => r.limit_amount !== null)
  return {
    uzs: priced.length ? priced.reduce((s, r) => s + r.outstanding! * r.rate_uzs!, 0) : null,
    asOf: fresh.map((r) => r.as_of!).sort()[0] ?? null,
    overLimits: fresh.filter((r) => (r.over_limit ?? 0) > 0).length,
    usedPct: limits.length && limits.every((r) => !isSilent(r, today)) ? debtTotals(limits).usedPct : null,
  }
}

/** The last day of the month before: what the portal asks to have reported. */
export function monthEndBefore(today: string): string {
  const [y, m] = today.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, 0)).toISOString().slice(0, 10)
}

/** Policies with limits whose debts were not reported since the last month end. */
export function reportsDue(rows: readonly BuyerDebt[], today: string): { policy_id: string; policy_number: string; date: string }[] {
  const date = monthEndBefore(today)
  const byPolicy = new Map<string, { policy_number: string; as_of: string | null }>()
  for (const r of rows) {
    if (r.limit_amount === null) continue
    byPolicy.set(r.policy_id, { policy_number: r.policy_number, as_of: r.as_of ?? byPolicy.get(r.policy_id)?.as_of ?? null })
  }
  return [...byPolicy].flatMap(([policy_id, p]) =>
    p.as_of !== null && p.as_of >= date ? [] : [{ policy_id, policy_number: p.policy_number, date }],
  )
}

// ---------------------------------------------------------------------------
// The report being filled in
// ---------------------------------------------------------------------------

export interface DebtRow {
  entity_id: string
  name: string
  limit: number | null
  /** What was reported last, shown as a hint. */
  last: number | null
  /** As typed, "" while empty. */
  outstanding: string
  overdue: string
}

/** Every buyer of the policy we know of, amounts empty: a debt nobody typed
 * is never sent as last month's. */
export function startingRows(rows: readonly BuyerDebt[], policyId: string): DebtRow[] {
  return rows
    .filter((r) => r.policy_id === policyId)
    .map((r) => ({ entity_id: r.buyer_id, name: r.buyer_name, limit: r.limit_amount, last: r.outstanding, outstanding: '', overdue: '' }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

export type DebtRowProblem = 'overdueMore' | 'overdueAlone'

export function debtRowProblem(r: Pick<DebtRow, 'outstanding' | 'overdue'>): DebtRowProblem | null {
  const overdue = parseAmount(r.overdue) ?? 0
  if (!overdue) return null
  const owed = parseAmount(r.outstanding)
  if (owed === null) return 'overdueAlone'
  return overdue > owed ? 'overdueMore' : null
}

export function debtsToSend(rows: readonly DebtRow[]): { entity_id: string; outstanding: number; overdue: number }[] {
  return rows.flatMap((r) => {
    const outstanding = parseAmount(r.outstanding)
    return outstanding === null ? [] : [{ entity_id: r.entity_id, outstanding, overdue: parseAmount(r.overdue) ?? 0 }]
  })
}

/** A pasted list put into the form: known buyers filled, others added, a name
 * no company answers to returned by name. A buyer listed twice adds up. */
export function fillFromList(
  rows: readonly DebtRow[],
  pasted: readonly PastedBuyer[],
  match: (row: PastedBuyer, index: number) => { id: string; name: string } | null,
): { rows: DebtRow[]; unknown: string[] } {
  const sums = new Map<string, { name: string; owed: number; late: number }>()
  const unknown: string[] = []
  pasted.forEach((p, i) => {
    const company = match(p, i)
    if (!company) {
      unknown.push(p.name)
      return
    }
    if (p.amount === null) return
    const sum = sums.get(company.id) ?? { name: company.name, owed: 0, late: 0 }
    sum.owed += p.amount
    sum.late += p.overdue ?? 0
    sums.set(company.id, sum)
  })
  const text = (n: number) => String(Math.round(n * 100) / 100)
  const filled = (s: { owed: number; late: number }) => ({ outstanding: text(s.owed), overdue: s.late ? text(s.late) : '' })
  const known = new Set(rows.map((r) => r.entity_id))
  return {
    rows: [
      ...rows.map((r) => (sums.has(r.entity_id) ? { ...r, ...filled(sums.get(r.entity_id)!) } : r)),
      ...[...sums]
        .filter(([id]) => !known.has(id))
        .map(([id, s]) => ({ entity_id: id, name: s.name, limit: null, last: null, ...filled(s) })),
    ],
    unknown,
  }
}
