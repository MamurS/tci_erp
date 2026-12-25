/**
 * Technical accounts with the reinsurers (migration 0113). What an account
 * carries is worked out by the database; this module names the shapes, adds
 * the lines of the account being prepared up into its balance, and splits the
 * balance as v_reinsurance_account_shares does, the leader taking the rounding.
 */

import { parseAmount } from '../../components/ui/amount'
import type { TreatyKind } from './model'

export const ACCOUNT_ITEMS = ['premium', 'commission', 'claim_paid', 'recovery', 'other'] as const
export type AccountItem = (typeof ACCOUNT_ITEMS)[number]
export type AccountState = 'open' | 'part_paid' | 'overdue' | 'settled' | 'cancelled'

export interface AccountLine {
  item: AccountItem
  policy_id: string | null
  claim_id: string | null
  entity_id: string | null
  policy_number: string | null
  claim_number: string | null
  entity_name: string | null
  description?: string | null
  currency_code: string
  to_date: number
  previous: number
  amount: number
  /** null: no exchange rate, the account cannot be issued. */
  rate: number | null
  amount_treaty: number | null
}

export interface AccountShare {
  entity_id: string
  name: string
  share_pct: number
  is_lead: boolean
  balance: number
  paid: number
  outstanding: number
}

export interface RiskRow {
  policy_number: string
  policyholder: string | null
  buyer: string
  country_code: string | null
  limit: number
  currency_code: string
  insured_percentage: number
  payment_terms_days: number | null
  liability: number
  ceded: number | null
}
export interface LossRow {
  claim_number: string
  policy_number: string
  buyer: string
  loss_date: string
  status: string
  currency_code: string
  incurred: number
  paid: number
  outstanding: number
  recovered: number
  share: number
}

export interface Account {
  id: string
  account_number: string
  treaty_id: string
  treaty_number: string
  treaty_name: string
  kind: TreatyKind
  treaty_reference: string | null
  period_from: string
  period_to: string
  currency_code: string
  due_on: string
  note: string | null
  bordereaux: { risks?: RiskRow[]; losses?: LossRow[] }
  issued_at: string
  cancelled_at: string | null
  cancel_reason: string | null
  premium: number
  commission: number
  claims_paid: number
  recoveries: number
  other: number
  /** Above zero we owe the reinsurers, below zero they owe us. */
  balance: number
  paid: number
  outstanding: number
  shares: AccountShare[]
  state: AccountState
  may_cancel: boolean
}

export interface AccountDue {
  treaty_id: string
  treaty_number: string
  treaty_name: string
  kind: TreatyKind
  currency_code: string
  period_from: string
  period_to: string
  send_by: string
}

export interface ReinsurerPayment {
  id: string
  account_id: string
  entity_id: string
  entity_name: string
  amount: number
  paid_on: string
  reference: string
  reverses_id: string | null
  reversed: boolean
}

export interface OtherItem {
  description: string
  amount: string
}

const cents = (v: number) => Math.round(v * 100) / 100
/** Commission and claims reduce what we owe; everything else adds to it. */
export const signOf = (item: AccountItem): 1 | -1 =>
  item === 'commission' || item === 'claim_paid' ? -1 : 1

export type Totals = Record<AccountItem, number> & { balance: number; missingRates: string[] }

export function totalsOf(
  lines: readonly Pick<AccountLine, 'item' | 'currency_code' | 'amount_treaty'>[],
): Totals {
  const out: Totals = {
    premium: 0,
    commission: 0,
    claim_paid: 0,
    recovery: 0,
    other: 0,
    balance: 0,
    missingRates: [],
  }
  for (const l of lines) {
    if (l.amount_treaty === null) {
      if (!out.missingRates.includes(l.currency_code)) out.missingRates.push(l.currency_code)
      continue
    }
    out[l.item] = cents(out[l.item] + l.amount_treaty)
    out.balance = cents(out.balance + signOf(l.item) * l.amount_treaty)
  }
  return out
}

/** The other items a person typed, as lines; null while one is half filled. */
export function otherLines(items: readonly OtherItem[], currency: string): AccountLine[] | null {
  const out: AccountLine[] = []
  for (const i of items) {
    const amount = parseAmount(i.amount)
    const description = i.description.trim()
    if (!description && !i.amount.trim()) continue
    if (!description || !amount) return null
    out.push({
      item: 'other',
      policy_id: null,
      claim_id: null,
      entity_id: null,
      policy_number: null,
      claim_number: null,
      entity_name: null,
      description,
      currency_code: currency,
      to_date: amount,
      previous: 0,
      amount,
      rate: 1,
      amount_treaty: amount,
    })
  }
  return out
}

export function splitBalance<T extends { share_pct: number; is_lead: boolean }>(
  balance: number,
  panel: readonly T[],
): (T & { part: number })[] {
  // Postgres rounds a half away from zero.
  const parts = panel.map(
    (p) => Math.sign(balance) * cents((Math.abs(balance) * p.share_pct) / 100),
  )
  const rest = cents(balance - parts.reduce((a, b) => a + b, 0))
  return panel.map((p, i) => ({ ...p, part: cents(parts[i]! + (p.is_lead ? rest : 0)) }))
}

export type Direction = 'we_pay' | 'they_pay' | 'even'
export const directionOf = (balance: number): Direction =>
  balance > 0 ? 'we_pay' : balance < 0 ? 'they_pay' : 'even'

/** What is still open with each reinsurer, per currency, across accounts. */
export interface OpenBalance {
  entity_id: string
  name: string
  currency_code: string
  outstanding: number
  overdue: boolean
}
export function openBalances(accounts: readonly Account[]): OpenBalance[] {
  const out = new Map<string, OpenBalance>()
  for (const a of accounts) {
    if (a.state === 'cancelled' || a.state === 'settled') continue
    for (const s of a.shares) {
      if (s.outstanding === 0) continue
      const key = `${s.entity_id}/${a.currency_code}`
      const row = out.get(key) ?? {
        entity_id: s.entity_id,
        name: s.name,
        currency_code: a.currency_code,
        outstanding: 0,
        overdue: false,
      }
      row.outstanding = cents(row.outstanding + s.outstanding)
      row.overdue ||= a.state === 'overdue'
      out.set(key, row)
    }
  }
  return [...out.values()]
    .filter((r) => r.outstanding !== 0)
    .sort((a, b) => a.name.localeCompare(b.name) || a.currency_code.localeCompare(b.currency_code))
}

/** The lines of an account in the order of the statement, one group an item. */
export function groupLines<T extends { item: AccountItem }>(lines: readonly T[]) {
  return ACCOUNT_ITEMS.map((item) => ({
    item,
    lines: lines.filter((l) => l.item === item),
  })).filter((g) => g.lines.length > 0)
}
