/**
 * «Расчёты по премии» (0124), pure: who owes what, by age; what is still to be
 * billed; the reconciliation statement agreed with the policyholder. Every
 * figure comes from the database — this file only adds rows up, in UZS across
 * currencies (a missing rate is counted, never read as zero), and mirrors who
 * may do what so a button is offered only where the database will accept it.
 */

import { actsAs } from '../../lib/roleGrouping'
import type { UserRole } from '../../lib/roles'
import type { DerivedStatus } from '../policies/premium'

export const RECEIVABLE_VIEWS = ['debtors', 'bills', 'additional', 'statements', 'brokers', 'payments', 'accounting'] as const
export type ReceivableView = (typeof RECEIVABLE_VIEWS)[number]

/** Bank statements and the accounting movements are commercial underwriting's
 * (0056, 0129); admin reads them. */
export function receivableViewsFor(roles: readonly UserRole[]): readonly ReceivableView[] {
  return actsAs(roles, 'commercial_underwriter', 'admin')
    ? RECEIVABLE_VIEWS
    : RECEIVABLE_VIEWS.filter((v) => v !== 'payments' && v !== 'accounting')
}

export function parseReceivableView(
  value: string | null,
  roles: readonly UserRole[],
): ReceivableView {
  return receivableViewsFor(roles).find((v) => v === value) ?? 'debtors'
}

/** Bills, payments, refunds, additional premium, statements. */
export const mayBill = (roles: readonly UserRole[]) => actsAs(roles, 'commercial_underwriter')
/** Contacts with the policyholder and their answer on paper. */
export const mayContact = (roles: readonly UserRole[]) =>
  actsAs(roles, 'commercial_underwriter', 'sales')

/** The ages of a debt, as tci.v_premium_receivables names them. */
export const BUCKETS = ['not_due', 'd30', 'd60', 'd90', 'older'] as const
export type Bucket = (typeof BUCKETS)[number]

/** The colour of an age: calm until it is late, then warmer. */
export const BUCKET_FILL: Record<Bucket, string> = {
  not_due: 'bg-accent-200',
  d30: 'bg-warning-200',
  d60: 'bg-warning-400',
  d90: 'bg-danger-300',
  older: 'bg-danger-500',
}

export interface Bill {
  instalment_id: string
  policy_id: string
  policy_number: string
  policy_status: string
  entity_id: string
  entity_name: string
  currency_code: string
  sequence: number
  origin: 'schedule' | 'additional'
  due_date: string
  amount: number
  paid_amount: number
  outstanding: number
  invoice_number: string | null
  invoice_date: string | null
  derived_status: DerivedStatus
  days_overdue: number
  bucket: Bucket
  rate_uzs: number | null
}

export interface AdditionalPremium {
  policy_id: string
  policy_number: string
  policy_status: string
  entity_id: string
  entity_name: string
  currency_code: string
  premium_basis: string
  minimum_premium: number
  earned_premium: number
  due_total: number
  billed_total: number
  unbilled: number
  expiry_date: string
  final: boolean
  declarations_accepted: number
  rate_uzs: number | null
}

export interface ToReturn {
  policy_id: string
  policy_number: string
  policy_status: string
  entity_id: string
  entity_name: string
  currency_code: string
  credit: number
  rate_uzs: number | null
}

export const CHANNELS = ['call', 'email', 'letter', 'meeting'] as const
export type Channel = (typeof CHANNELS)[number]

export interface Followup {
  id: string
  entity_id: string
  channel: Channel
  contacted_on: string
  note: string
  promised_on: string | null
  created_by: string | null
  created_at: string
}

export type Ages = Record<Bucket, number>
const noAges = (): Ages => ({ not_due: 0, d30: 0, d60: 0, d90: 0, older: 0 })
const cents = (v: number) => Math.round(v * 100)

/** One policyholder in one currency: what they owe, by age. */
export interface Debtor {
  key: string
  entity_id: string
  entity_name: string
  currency_code: string
  ages: Ages
  outstanding: number
  overdue: number
  oldestDays: number
  policies: string[]
  bills: Bill[]
  overdueUzs: number | null
  outstandingUzs: number | null
}

export function debtorsOf(bills: readonly Bill[]): Debtor[] {
  const by = new Map<string, Debtor>()
  for (const b of bills) {
    const key = `${b.entity_id}/${b.currency_code}`
    const d = by.get(key) ?? {
      key,
      entity_id: b.entity_id,
      entity_name: b.entity_name,
      currency_code: b.currency_code,
      ages: noAges(),
      outstanding: 0,
      overdue: 0,
      oldestDays: 0,
      policies: [],
      bills: [],
      overdueUzs: b.rate_uzs === null ? null : 0,
      outstandingUzs: b.rate_uzs === null ? null : 0,
    }
    d.ages[b.bucket] = (cents(d.ages[b.bucket]) + cents(b.outstanding)) / 100
    d.outstanding = (cents(d.outstanding) + cents(b.outstanding)) / 100
    if (b.bucket !== 'not_due') d.overdue = (cents(d.overdue) + cents(b.outstanding)) / 100
    if (b.rate_uzs !== null) {
      d.outstandingUzs = d.outstanding * b.rate_uzs
      d.overdueUzs = d.overdue * b.rate_uzs
    }
    d.oldestDays = Math.max(d.oldestDays, b.days_overdue)
    if (!d.policies.includes(b.policy_number)) d.policies.push(b.policy_number)
    d.bills.push(b)
    by.set(key, d)
  }
  for (const d of by.values())
    d.bills.sort((a, b) => a.due_date.localeCompare(b.due_date) || a.sequence - b.sequence)
  // The largest overdue amount first; without a rate the row cannot be
  // compared, so it goes on top rather than out of sight.
  const weight = (v: number | null) => (v === null ? Infinity : v)
  const order = (a: number, b: number) => (a === b ? 0 : b > a ? 1 : -1)
  return [...by.values()].sort(
    (a, b) =>
      order(weight(a.overdueUzs), weight(b.overdueUzs)) ||
      order(weight(a.outstandingUzs), weight(b.outstandingUzs)) ||
      a.entity_name.localeCompare(b.entity_name),
  )
}

/** The whole book by age, in UZS. */
export function agesInUzs(bills: readonly Bill[]): {
  ages: Ages
  total: number
  overdue: number
  missingRates: number
} {
  const ages = noAges()
  let missingRates = 0
  for (const b of bills) {
    if (b.rate_uzs === null) missingRates += 1
    else ages[b.bucket] += b.outstanding * b.rate_uzs
  }
  const total = BUCKETS.reduce((sum, k) => sum + ages[k], 0)
  return { ages, total, overdue: total - ages.not_due, missingRates }
}

export function sumUzs<T extends { rate_uzs: number | null }>(
  rows: readonly T[],
  amount: (row: T) => number,
): { total: number; missingRates: number } {
  let total = 0
  let missingRates = 0
  for (const r of rows) {
    if (r.rate_uzs === null) missingRates += 1
    else total += amount(r) * r.rate_uzs
  }
  return { total, missingRates }
}

/** The latest contact per policyholder; `rows` come newest first. */
export function latestFollowups(rows: readonly Followup[]): Map<string, Followup> {
  const out = new Map<string, Followup>()
  for (const r of rows) if (!out.has(r.entity_id)) out.set(r.entity_id, r)
  return out
}

/** Promised a day that has passed, and something is still overdue. */
export function promiseBroken(
  followup: Followup | undefined,
  overdue: number,
  today: string,
): boolean {
  return !!followup?.promised_on && followup.promised_on < today && overdue > 0
}

/** tci.cancel_premium_instalment takes a bill of a terminated policy, or an
 * additional one; the database has the last word on the amounts. */
export function mayCancelBill(b: Pick<Bill, 'policy_status' | 'origin'>): boolean {
  return b.policy_status === 'cancelled' || b.origin === 'additional'
}

// ---- reconciliation statements --------------------------------------------

export const STATEMENT_STATUSES = ['issued', 'confirmed', 'disputed', 'cancelled'] as const
export type StatementStatus = (typeof STATEMENT_STATUSES)[number]
export const LINE_KINDS = ['bill', 'payment', 'reversal', 'refund'] as const
export type LineKind = (typeof LINE_KINDS)[number]

export interface StatementLine {
  on: string
  kind: LineKind
  policy_number: string
  document: string | null
  due: string | null
  debit: number
  credit: number
}

export interface StatementFigures {
  opening: number
  debit: number
  credit: number
  closing: number
  lines: StatementLine[]
}

export interface Statement {
  id: string
  statement_number: string
  entity_id: string
  entity_name: string
  currency_code: string
  period_from: string
  period_to: string
  figures: StatementFigures
  closing_balance: number
  note: string | null
  status: StatementStatus
  insurer_name: string | null
  issued_at: string
  answered_at: string | null
  their_balance: number | null
  their_comment: string | null
  /** staff only */
  answered_via?: string | null
  cancel_reason?: string | null
  cancelled_at?: string | null
}

/** Whose money the balance is: above zero the policyholder owes the premium,
 * below zero the insurer holds money of theirs. */
export function owedBy(balance: number): 'policyholder' | 'insurer' | 'nobody' {
  return balance > 0 ? 'policyholder' : balance < 0 ? 'insurer' : 'nobody'
}

/** The balance after each line. */
export function runningBalances(figures: StatementFigures): number[] {
  let at = cents(figures.opening)
  return figures.lines.map((l) => {
    at += cents(l.debit) - cents(l.credit)
    return at / 100
  })
}

/** Their figure less ours: what is left to find together. */
export function disagreement(
  s: Pick<Statement, 'their_balance' | 'closing_balance'>,
): number | null {
  return s.their_balance === null
    ? null
    : (cents(s.their_balance) - cents(s.closing_balance)) / 100
}

/** One unsettled statement per policyholder and currency (0124). */
export function waitingStatement(
  rows: readonly Statement[],
  entityId: string,
  currency: string,
): Statement | undefined {
  return rows.find(
    (s) =>
      s.entity_id === entityId &&
      s.currency_code === currency &&
      (s.status === 'issued' || s.status === 'disputed'),
  )
}

/** The period offered: from the day after the last statement agreed, or the
 * start of the year, to the end of the last month. */
export function suggestedPeriod(
  rows: readonly Statement[],
  entityId: string,
  currency: string,
  today: string,
): { from: string; to: string } {
  const monthEnd = new Date(`${today.slice(0, 7)}-01T00:00:00Z`)
  monthEnd.setUTCDate(0)
  let to = monthEnd.toISOString().slice(0, 10)
  const last = rows
    .filter(
      (s) =>
        s.entity_id === entityId && s.currency_code === currency && s.status === 'confirmed',
    )
    .map((s) => s.period_to)
    .sort()
    .at(-1)
  let from = `${to.slice(0, 4)}-01-01`
  if (last) {
    const next = new Date(`${last}T00:00:00Z`)
    next.setUTCDate(next.getUTCDate() + 1)
    from = next.toISOString().slice(0, 10)
  }
  if (from > to) to = today
  return from > to ? { from: to, to } : { from, to }
}
