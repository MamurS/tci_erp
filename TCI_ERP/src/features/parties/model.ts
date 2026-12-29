/**
 * The outside parties of a policy (0138), pure: the beneficiary a claim is
 * paid to, and the broker with its commission. The rules live in the database;
 * this file says which record holds today, who may write, and what a dialog
 * can already tell.
 */

import { actsAs } from '../../lib/roleGrouping'
import type { UserRole } from '../../lib/roles'

export interface Payee {
  id: string
  policy_id: string
  entity_id: string
  name: string
  all_buyers: boolean
  buyers: { id: string; name: string }[]
  reference: string
  signed_on: string | null
  valid_from: string
  ended_on: string | null
  end_reason: string | null
  note: string | null
}

export interface Broker {
  id: string
  policy_id: string | null
  insurance_request_id: string | null
  entity_id: string
  name: string
  commission_pct: number
  agreement: string | null
  valid_from: string | null
  ended_on: string | null
  replaced_at: string | null
  end_reason: string | null
}

/** tci.v_broker_accounts: one broker in one currency. */
export interface BrokerAccount {
  broker_id: string
  broker_name: string
  registration_number: string | null
  currency_code: string
  premium: number
  commission: number
  paid: number
  balance: number
  policies: number
  rate_uzs: number | null
}

/** tci.v_broker_commissions: the commission of one premium payment. */
export interface Commission {
  payment_id: string
  broker_id: string
  policy_id: string
  policy_number: string
  payment_date: string
  currency_code: string
  premium: number
  commission_pct: number
  commission: number
}

export interface BrokerPayment {
  id: string
  entity_id: string
  currency_code: string
  amount: number
  paid_on: string
  reference: string
  note: string | null
  reverses_id: string | null
}

/** tci.claim_payee: who a claim payment is due to on a day. */
export interface ClaimPayee {
  holder_id: string
  holder_name: string
  payee_id: string | null
  payee_name: string | null
  reference: string | null
  all_buyers: boolean | null
  blocked: boolean
}

export const MAX_COMMISSION_PCT = 50

export const mayNameParties = (roles: readonly UserRole[]) => actsAs(roles, 'commercial_underwriter')
/** Sales names the broker while it is still a submission. */
export const mayNameBroker = (roles: readonly UserRole[], on: 'policy' | 'request') =>
  on === 'policy' ? mayNameParties(roles) : actsAs(roles, 'commercial_underwriter', 'sales')

export type HoldState = 'coming' | 'live' | 'ended'

/** Whether a record holds on `day` (YYYY-MM-DD); its last day still counts. */
export function holdState(
  row: { valid_from: string | null; ended_on: string | null; replaced_at?: string | null },
  day: string,
): HoldState {
  if (row.replaced_at || (row.ended_on !== null && row.ended_on < day)) return 'ended'
  return row.valid_from !== null && row.valid_from > day ? 'coming' : 'live'
}

/** What holds or will hold first, then the ended ones, newest first. */
export function byState<T extends { valid_from: string | null; ended_on: string | null; replaced_at?: string | null }>(
  rows: readonly T[],
  day: string,
): { current: T[]; ended: T[] } {
  const from = (r: T) => r.valid_from ?? ''
  const newest = [...rows].sort((a, b) => from(b).localeCompare(from(a)))
  return {
    current: newest.filter((r) => holdState(r, day) !== 'ended'),
    ended: newest.filter((r) => holdState(r, day) === 'ended'),
  }
}

/** The open record a change replaces: one per policy (0138's unique index). */
export const openBroker = (rows: readonly Broker[]) =>
  rows.find((b) => b.ended_on === null && b.replaced_at === null) ?? null

export function commissionOf(premium: number, pct: number): number {
  return Math.round(Math.round(premium * 100) * (pct / 100)) / 100
}

export function validCommission(value: string): boolean {
  const n = Number(value)
  return value.trim() !== '' && Number.isFinite(n) && n >= 0 && n <= MAX_COMMISSION_PCT
}

/** Payments of one broker and currency with what a reversal undid marked. */
export function paymentsOf(rows: readonly BrokerPayment[], broker: string, currency: string) {
  const own = rows.filter((p) => p.entity_id === broker && p.currency_code === currency)
  const undone = new Set(own.map((p) => p.reverses_id).filter(Boolean))
  return own.map((p) => ({ ...p, reversed: undone.has(p.id), reversal: p.reverses_id !== null }))
}

/** What is still due to brokers, in UZS. */
export function openInUzs(rows: readonly BrokerAccount[]): { total: number; missingRates: number } {
  const open = rows.filter((r) => r.balance > 0)
  return {
    total: open.reduce((sum, r) => sum + r.balance * (r.rate_uzs ?? 0), 0),
    missingRates: open.filter((r) => r.rate_uzs === null).length,
  }
}

/** As many decimals as the percentage has: 10, 12.5, 7.25. */
export const pctDigits = (pct: number) => (String(pct).split('.')[1] ?? '').length
