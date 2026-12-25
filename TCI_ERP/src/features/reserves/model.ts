/**
 * Insurance reserves (0117): two bases side by side — the Regulation on
 * insurers' reserves («statutory») and what we expect to pay («estimate»).
 * The database calculates every line; this module only adds lines up, always
 * in UZS at the line's own rate, and mirrors the few rules a form needs
 * (contract-tested against the migration text).
 */

import { actsAs } from '../../lib/roleGrouping'
import type { Acting } from '../../lib/roleGrouping'
import type { UserRole } from '../../lib/roles'

export const RESERVE_VIEWS = ['overview', 'claims', 'policies', 'valuations'] as const
export type ReserveView = (typeof RESERVE_VIEWS)[number]
export const parseReserveView = (raw: string | null): ReserveView =>
  RESERVE_VIEWS.find((v) => v === raw) ?? 'overview'

export const BASES = ['statutory', 'estimate'] as const
export type Basis = (typeof BASES)[number]
export const parseBasis = (raw: string | null): Basis => (raw === 'estimate' ? 'estimate' : 'statutory')

/** What makes up a reserve, in reading order. Expected recoveries are apart:
 * they are never taken off a reserve. */
export const COMPONENTS = ['unearned', 'reported', 'notified', 'ibnr', 'handling'] as const
export type Component = (typeof COMPONENTS)[number]

export const LINE_BASES = ['premium', 'approved', 'handler', 'calculated', 'claimed', 'dispute', 'overdue'] as const

export const RESERVE_READERS: readonly UserRole[] = [
  'admin',
  'commercial_underwriter',
  'credit_underwriter',
  'claims',
]
export const mayFixReserves = (acting: Acting) => actsAs(acting, 'commercial_underwriter')
export const mayEstimate = (acting: Acting) => actsAs(acting, 'claims')

export interface ReserveLine {
  component: Component | 'recovery'
  policy_id: string
  claim_id: string | null
  notification_id: string | null
  entity_id: string | null
  currency_code: string
  statutory: number
  estimate: number
  ceded_statutory: number
  ceded_estimate: number
  rate_uzs: number | null
  loss_date: string | null
  basis: string
  detail: Record<string, unknown>
  policy_number: string
  policyholder: string
  claim_number: string | null
  buyer: string | null
}

export interface ComponentSum {
  component: Component | 'recovery'
  statutory: number
  estimate: number
  ceded_statutory: number
  ceded_estimate: number
}

export interface Assumptions {
  acquisition_pct: number
  prevention_pct: number
  handling_pct: number
  ibnr_min_pct: number
  loss_ratio_pct: number
  reporting_lag_months: number
  overdue_pct: number[]
}

export interface Valuation {
  id: string
  valuation_number: string
  as_of: string
  assumptions: Assumptions
  note: string | null
  created_at: string
  created_by_name: string | null
  cancelled_at: string | null
  cancel_reason: string | null
  components: ComponentSum[]
  may_cancel: boolean
}

export interface RunOff {
  valuation_id: string
  as_of: string
  reserved: number
  paid_since: number
  remaining: number
  result: number
}

export interface ClaimEstimate {
  id: string
  loss_amount: number | null
  recovery_amount: number | null
  reason: string
  created_at: string
}

/** The components in UZS; a line without a rate is counted, never read as 0. */
export function sumLines(lines: readonly ReserveLine[]): { components: ComponentSum[]; missingRates: number } {
  const sums = new Map<string, ComponentSum>()
  let missingRates = 0
  for (const l of lines) {
    if (l.rate_uzs === null) {
      missingRates += 1
      continue
    }
    const s = sums.get(l.component) ?? {
      component: l.component,
      statutory: 0,
      estimate: 0,
      ceded_statutory: 0,
      ceded_estimate: 0,
    }
    s.statutory += l.statutory * l.rate_uzs
    s.estimate += l.estimate * l.rate_uzs
    s.ceded_statutory += l.ceded_statutory * l.rate_uzs
    s.ceded_estimate += l.ceded_estimate * l.rate_uzs
    sums.set(l.component, s)
  }
  return { components: [...sums.values()], missingRates }
}

export interface Figure {
  gross: number
  ceded: number
  net: number
}

const NOTHING: Figure = { gross: 0, ceded: 0, net: 0 }

export function figureOf(sums: readonly ComponentSum[], component: ComponentSum['component'], basis: Basis): Figure {
  const s = sums.find((x) => x.component === component)
  if (!s) return NOTHING
  const gross = s[basis]
  const ceded = basis === 'statutory' ? s.ceded_statutory : s.ceded_estimate
  return { gross, ceded, net: gross - ceded }
}

/** The whole reserve; expected recoveries stay out of it. */
export function totalOf(sums: readonly ComponentSum[], basis: Basis): Figure {
  return COMPONENTS.map((c) => figureOf(sums, c, basis)).reduce(
    (a, f) => ({ gross: a.gross + f.gross, ceded: a.ceded + f.ceded, net: a.net + f.net }),
    NOTHING,
  )
}

/** One claim, or one overdue account nobody claimed yet: its reserve, the
 * cost of handling and what we expect to get back, in its own currency. */
export interface LossRow {
  key: string
  line: ReserveLine
  handling: number
  recovery: number
}

export function lossRows(lines: readonly ReserveLine[]): LossRow[] {
  const keyOf = (l: ReserveLine) => l.claim_id ?? l.notification_id ?? ''
  const rows = new Map<string, LossRow>()
  // A paid claim waiting for a recovery has no reserve line of its own.
  for (const l of [...lines].sort((a, b) => rank(a) - rank(b))) {
    const key = keyOf(l)
    if (!key) continue
    const row = rows.get(key) ?? {
      key,
      line: rank(l) === 0 ? l : { ...l, component: 'reported', statutory: 0, estimate: 0, ceded_statutory: 0, ceded_estimate: 0 },
      handling: 0,
      recovery: 0,
    }
    if (l.component === 'handling') row.handling += l.estimate
    if (l.component === 'recovery') row.recovery += l.estimate
    rows.set(key, row)
  }
  return [...rows.values()].sort(
    (a, b) => b.line.estimate * (b.line.rate_uzs ?? 0) - a.line.estimate * (a.line.rate_uzs ?? 0),
  )
}
const rank = (l: ReserveLine) => (l.component === 'reported' || l.component === 'notified' ? 0 : 1)

export interface PolicyRow {
  policy_id: string
  policy_number: string
  policyholder: string
  currency_code: string
  rate_uzs: number | null
  written: number
  earned: number
  unearned: Record<Basis, number>
  ibnr: Record<Basis, number>
}

export function policyRows(lines: readonly ReserveLine[]): PolicyRow[] {
  const rows = new Map<string, PolicyRow>()
  for (const l of lines) {
    if (l.component !== 'unearned' && l.component !== 'ibnr') continue
    const row = rows.get(l.policy_id) ?? {
      policy_id: l.policy_id,
      policy_number: l.policy_number,
      policyholder: l.policyholder,
      currency_code: l.currency_code,
      rate_uzs: l.rate_uzs,
      written: 0,
      earned: 0,
      unearned: { statutory: 0, estimate: 0 },
      ibnr: { statutory: 0, estimate: 0 },
    }
    if (l.component === 'unearned') {
      row.written = Number(l.detail.written ?? 0)
      row.earned = Number(l.detail.earned ?? 0)
    }
    row[l.component] = { statutory: l.statutory, estimate: l.estimate }
    rows.set(l.policy_id, row)
  }
  const worth = (r: PolicyRow) => (r.unearned.statutory + r.ibnr.statutory) * (r.rate_uzs ?? 0)
  return [...rows.values()].sort((a, b) => worth(b) - worth(a))
}

/** The last day of the quarter before this day: the reporting date. */
export function lastQuarterEnd(today: string): string {
  const [y, m] = today.split('-').map(Number) as [number, number]
  return new Date(Date.UTC(y, Math.floor((m - 1) / 3) * 3, 0)).toISOString().slice(0, 10)
}

/** How far back a day may still be calculated (0117). */
export const VALUATION_WINDOW_DAYS = 200

/** Mirrors tci.reserve_assumptions_valid. */
export function assumptionsValid(a: Assumptions): boolean {
  const within = (v: number, lo: number, hi: number) => Number.isFinite(v) && v >= lo && v <= hi
  return (
    a.acquisition_pct >= 0 &&
    a.prevention_pct >= 0 &&
    a.acquisition_pct + a.prevention_pct < 100 &&
    within(a.handling_pct, 0, 3) &&
    within(a.ibnr_min_pct, 10, 100) &&
    within(a.loss_ratio_pct, 0, 300) &&
    Number.isInteger(a.reporting_lag_months) &&
    within(a.reporting_lag_months, 1, 12) &&
    a.overdue_pct.length === 4 &&
    a.overdue_pct.every((v, i) => within(v, i === 0 ? 0 : a.overdue_pct[i - 1]!, 100))
  )
}

/** When a claim takes an estimate of its loss: not decided yet, or refused
 * and disputed. An approved one is reserved at what is still unpaid. */
export const LOSS_ESTIMATE_STATUSES = ['submitted', 'under_assessment', 'info_requested', 'declined'] as const
export const takesLossEstimate = (status: string) =>
  (LOSS_ESTIMATE_STATUSES as readonly string[]).includes(status)
