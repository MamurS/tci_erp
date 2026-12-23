/**
 * Policy endorsements (migration 0102), pure: which terms may change, how a
 * change reads, and from when it counts. The database decides everything
 * here again; this module only shows it (contract-tested in model.test.ts).
 */

import type { DeclarationFrequency, Policy, PolicyStatus } from '../types'
import { EM_DASH, formatAmount, formatDate, formatPercent, formatRate } from '../../../lib/format'

export type TermKind = 'percent' | 'rate' | 'money' | 'multiple' | 'days' | 'date'

/** tci.endorsable_terms(), in the order the terms are read. */
export const ENDORSABLE_TERMS = {
  insured_percentage: { label: 'policies.terms.insuredPercentage', kind: 'percent' },
  max_liability_amount: { label: 'policies.terms.maxLiabilityAmount', kind: 'money' },
  max_liability_premium_multiple: { label: 'policies.terms.maxLiabilityMultiple', kind: 'multiple' },
  nql_amount: { label: 'policies.terms.nql', kind: 'money' },
  deductible_each_loss: { label: 'policies.terms.deductibleEachLoss', kind: 'money' },
  aggregate_first_loss: { label: 'policies.terms.aggregateFirstLoss', kind: 'money' },
  premium_rate_pct: { label: 'policies.terms.premiumRate', kind: 'rate' },
  minimum_premium: { label: 'policies.terms.minimumPremium', kind: 'money' },
  estimated_annual_turnover: { label: 'policies.terms.estimatedTurnover', kind: 'money' },
  discretionary_limit: { label: 'policies.terms.discretionaryLimit', kind: 'money' },
  waiting_period_days: { label: 'policies.terms.waitingPeriod', kind: 'days' },
  max_extension_period_days: { label: 'policies.terms.maxExtensionPeriod', kind: 'days' },
  max_payment_terms_days: { label: 'policies.terms.maxPaymentTerms', kind: 'days' },
  noa_window_days: { label: 'policies.terms.noaWindow', kind: 'days' },
  expiry_date: { label: 'policies.fields.expiryDate', kind: 'date' },
} as const satisfies Record<string, { label: string; kind: TermKind }>

export type EndorsableTerm = keyof typeof ENDORSABLE_TERMS
export const TERM_KEYS = Object.keys(ENDORSABLE_TERMS) as EndorsableTerm[]

export type TermValue = number | string | null
export type EndorsementChanges = Partial<Record<EndorsableTerm, { from: TermValue; to: TermValue }>>

export const ENDORSEMENT_STATUSES = ['proposed', 'agreed', 'declined', 'withdrawn'] as const
export type EndorsementStatus = (typeof ENDORSEMENT_STATUSES)[number]

export interface Endorsement {
  id: string
  policy_id: string
  endorsement_number: number
  status: EndorsementStatus
  changes: EndorsementChanges
  reason: string
  effective_date: string
  proposed_at: string
  answered_at: string | null
  answered_via: 'portal' | 'staff' | null
  answer_note: string | null
  in_force_from: string | null
}

export interface StaffEndorsement extends Endorsement {
  proposed_by: string | null
  consent_date: string | null
}

export interface ClientEndorsement extends Endorsement {
  policy_number: string
  currency_code: string
}

export function endorsementTone(status: EndorsementStatus): 'warn' | 'pos' | 'neg' | 'neutral' {
  return status === 'proposed' ? 'warn' : status === 'agreed' ? 'pos' : status === 'declined' ? 'neg' : 'neutral'
}

/** An endorsement needs a policy in force (tci.propose_policy_endorsement). */
export function mayEndorse(status: PolicyStatus): boolean {
  return status === 'active' || status === 'suspended'
}

const same = (a: TermValue, b: TermValue): boolean =>
  a === b || (a !== null && b !== null && typeof a !== typeof b && Number(a) === Number(b)) ||
  (a !== null && b !== null && !Number.isNaN(Number(a)) && Number(a) === Number(b))

/** Only what differs is sent: the database lists the same terms. */
export function changedTerms(
  policy: Pick<Policy, never> & Record<string, unknown>,
  wanted: Partial<Record<EndorsableTerm, TermValue>>,
): Partial<Record<EndorsableTerm, TermValue>> {
  const out: Partial<Record<EndorsableTerm, TermValue>> = {}
  for (const key of TERM_KEYS) {
    if (!(key in wanted)) continue
    const value = wanted[key] ?? null
    if (!same((policy[key] ?? null) as TermValue, value)) out[key] = value
  }
  return out
}

/** The changes to show, in the reading order of the terms. */
export function changeRows(changes: EndorsementChanges): { term: EndorsableTerm; from: TermValue; to: TermValue }[] {
  return TERM_KEYS.flatMap((term) => {
    const change = changes[term]
    return change ? [{ term, from: change.from ?? null, to: change.to ?? null }] : []
  })
}

/** Rate and discretionary limit follow the DECLARATION period (0102): a
 * period keeps the terms of its first day, so a change counts from the first
 * period that begins on or after it. */
export function firstPeriodUnder(from: string, frequency: DeclarationFrequency): string {
  const [year, month, day] = from.split('-').map(Number)
  const step = frequency === 'monthly' ? 1 : 3
  const begin = Math.floor((month - 1) / step) * step
  const next = day === 1 && month - 1 === begin ? begin : begin + step
  const at = new Date(Date.UTC(year, next, 1))
  return at.toISOString().slice(0, 10)
}

export const PERIOD_TERMS: readonly EndorsableTerm[] = ['premium_rate_pct', 'discretionary_limit']

export function formatTerm(
  term: EndorsableTerm,
  value: TermValue,
  currency: string,
  locale: string,
  t: (key: string, values?: Record<string, unknown>) => string,
): string {
  if (value === null || value === '') return EM_DASH
  const n = Number(value)
  switch (ENDORSABLE_TERMS[term].kind) {
    case 'date':
      return formatDate(String(value), locale)
    case 'percent':
      return formatPercent(n / 100, locale, Number.isInteger(n) ? 0 : 2)
    case 'rate':
      return formatRate(n, locale)
    case 'multiple':
      return t('policies.terms.premiumMultiple', { value: formatAmount(n, locale, 1) })
    case 'days':
      return t('policies.terms.days', { count: n })
    case 'money':
      return `${formatAmount(n, locale)} ${currency}`
  }
}
