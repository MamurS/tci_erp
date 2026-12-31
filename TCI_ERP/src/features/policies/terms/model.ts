/**
 * The terms of cover as ONE working form (policy draft, submission,
 * endorsement, renewal), pure: what is typed, the figures offered to press,
 * and what the terms mean in money — the year's premium, the liability as a
 * multiple of it, and what would be paid on a loss. Nothing here decides
 * anything: the database checks the terms and computes every claim itself
 * (the example loss runs the same steps, claims/indemnity.ts).
 */

import { amountToPlain, parseAmount } from '../../../components/ui/amount'
import { calculateIndemnity } from '../../claims/indemnity'
import type { IndemnityTrace } from '../../claims/types'
import { liabilityBasis, liabilityColumns } from '../maxLiability'
import type { LiabilityBasis } from '../maxLiability'
import type { DeclarationFrequency, ProductStructure } from '../types'

export type TermKind = 'percent' | 'rate' | 'money' | 'days'

/** The numeric terms, in the order they are read, by section. */
export const TERM_FIELDS = {
  insured_percentage: { section: 'cover', kind: 'percent', label: 'policies.terms.insuredPercentage' },
  nql_amount: { section: 'cover', kind: 'money', label: 'policies.terms.nql' },
  deductible_each_loss: { section: 'cover', kind: 'money', label: 'policies.terms.deductibleEachLoss' },
  aggregate_first_loss: { section: 'cover', kind: 'money', label: 'policies.terms.aggregateFirstLoss' },
  estimated_annual_turnover: { section: 'premium', kind: 'money', label: 'policies.terms.estimatedTurnover' },
  premium_rate_pct: { section: 'premium', kind: 'rate', label: 'policies.terms.premiumRate' },
  minimum_premium: { section: 'premium', kind: 'money', label: 'policies.terms.minimumPremium' },
  discretionary_limit: { section: 'operation', kind: 'money', label: 'policies.terms.discretionaryLimit' },
  max_payment_terms_days: { section: 'operation', kind: 'days', label: 'policies.terms.maxPaymentTerms' },
  max_extension_period_days: { section: 'operation', kind: 'days', label: 'policies.terms.maxExtensionPeriod' },
  waiting_period_days: { section: 'operation', kind: 'days', label: 'policies.terms.waitingPeriod' },
} as const satisfies Record<string, { section: TermSection; kind: TermKind; label: string }>

export type TermSection = 'cover' | 'premium' | 'operation'
export const TERM_SECTIONS: readonly TermSection[] = ['cover', 'premium', 'operation']
export type TermKey = keyof typeof TERM_FIELDS
export const TERM_NUMBER_KEYS = Object.keys(TERM_FIELDS) as TermKey[]

/** A policy may have none of these (NULL in the database). */
export const OPTIONAL_TERMS: readonly TermKey[] = ['deductible_each_loss', 'aggregate_first_loss', 'estimated_annual_turnover']

export type TermsDraft = Record<TermKey, string> & {
  product_structure: ProductStructure | ''
  currency_code: string
  declaration_frequency: DeclarationFrequency | ''
  max_liability_basis: LiabilityBasis
  max_liability_value: string
}

type Num = number | string | null

/** Terms as the database keeps them: a policy's, or a submission's half-filled ones. */
export type TermsRow = Record<TermKey, Num> & {
  product_structure: ProductStructure | null
  currency_code: string | null
  declaration_frequency: DeclarationFrequency | null
  max_liability_amount: Num
  max_liability_premium_multiple: Num
}

const num = (v: Num | undefined): number | null => (v === null || v === undefined || v === '' ? null : Number(v))

export function draftFromTerms(row: TermsRow): TermsDraft {
  const basis = liabilityBasis(row.max_liability_amount, row.max_liability_premium_multiple)
  const numbers = Object.fromEntries(TERM_NUMBER_KEYS.map((k) => [k, amountToPlain(num(row[k]))])) as Record<TermKey, string>
  return {
    ...numbers,
    product_structure: row.product_structure ?? '',
    currency_code: row.currency_code ?? '',
    declaration_frequency: row.declaration_frequency ?? '',
    max_liability_basis: basis,
    max_liability_value: amountToPlain(num(basis === 'amount' ? row.max_liability_amount : row.max_liability_premium_multiple)),
  }
}

export type TermsColumns = Record<TermKey, number | null> & {
  max_liability_amount: number | null
  max_liability_premium_multiple: number | null
}

/** The numeric columns to save: an empty field is NULL. */
export function termsColumns(draft: TermsDraft): TermsColumns {
  return {
    ...(Object.fromEntries(TERM_NUMBER_KEYS.map((k) => [k, parseAmount(draft[k])])) as Record<TermKey, number | null>),
    ...liabilityColumns(draft.max_liability_basis, parseAmount(draft.max_liability_value)),
  }
}

const cents = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100

export interface TermsReading {
  /** rate × estimated turnover; null while either is missing. */
  expectedPremium: number | null
  minimumPremium: number | null
  /** The minimum as a share of the expected premium. */
  minimumShare: number | null
  /** What the year brings at least: the larger of the two. */
  premiumBase: number | null
  /** The maximum liability in money; a multiple counts on the MINIMUM premium
   * (tci.max_liability_of, 0106). */
  liability: number | null
  /** The maximum liability as a multiple of the minimum premium. */
  liabilityMultiple: number | null
}

export function readTerms(terms: TermsColumns): TermsReading {
  const { premium_rate_pct: rate, estimated_annual_turnover: turnover, minimum_premium: minimum } = terms
  const expected = rate !== null && turnover !== null ? cents((turnover * rate) / 100) : null
  const base = expected === null ? minimum : Math.max(expected, minimum ?? 0)
  const multiple = terms.max_liability_premium_multiple
  const liability = terms.max_liability_amount ?? (multiple !== null && minimum ? cents(multiple * minimum) : null)
  return {
    expectedPremium: expected,
    minimumPremium: minimum,
    minimumShare: expected && minimum !== null ? minimum / expected : null,
    premiumBase: base,
    liability,
    liabilityMultiple: liability !== null && minimum ? liability / minimum : null,
  }
}

/** The example runs the claim's own steps on a fully covered loss of a policy
 * that has paid nothing yet. Null until the percentage is known. */
export function exampleClaim(terms: TermsColumns, loss: number, currency: string): IndemnityTrace | null {
  if (terms.insured_percentage === null || !(loss > 0)) return null
  return calculateIndemnity({
    coveredAmount: loss,
    claimableAmount: loss,
    insuredPercentage: terms.insured_percentage,
    nqlAmount: terms.nql_amount,
    deductibleEachLoss: terms.deductible_each_loss,
    aggregateFirstLoss: terms.aggregate_first_loss,
    aflAlreadyConsumed: 0,
    maxLiabilityAmount: readTerms(terms).liability,
    liabilityAlreadyConsumed: 0,
    currency,
  })
}

/** 1, 2 or 5 followed by zeros: a loss a person would name. */
export function roundLoss(value: number): number {
  if (!(value > 0)) return 0
  const power = 10 ** Math.floor(Math.log10(value))
  const step = value / power
  return (step < 1.5 ? 1 : step < 3.5 ? 2 : step < 7.5 ? 5 : 10) * power
}

export const LOSS_SIZES = ['small', 'usual', 'large'] as const
export type LossSize = (typeof LOSS_SIZES)[number]

/** Three losses that show the terms at work: one under the NQL, an ordinary
 * one, and one beyond the maximum liability. */
export function exampleLosses(terms: TermsColumns): Partial<Record<LossSize, number>> {
  const { liability } = readTerms(terms)
  const nql = terms.nql_amount
  const usual = liability ? roundLoss(liability / 10) : terms.discretionary_limit ? roundLoss(terms.discretionary_limit * 2) : 0
  const out: Partial<Record<LossSize, number>> = {}
  if (nql && nql > 0) out.small = roundLoss(nql / 2)
  if (usual > 0) out.usual = nql && usual < nql ? roundLoss(nql * 2) : usual
  if (liability) out.large = roundLoss(liability * 2)
  return out
}

export interface Shortcut {
  key: string
  /** The plain value the field takes. */
  value: string
  kind: 'percent' | 'days' | 'ofExpected' | 'timesPremium'
  figure: number
}

const FIXED: Partial<Record<TermKey, { kind: 'percent' | 'days'; values: readonly number[] }>> = {
  insured_percentage: { kind: 'percent', values: [80, 85, 90] },
  max_payment_terms_days: { kind: 'days', values: [60, 90, 120, 180] },
  max_extension_period_days: { kind: 'days', values: [30, 60, 90] },
  waiting_period_days: { kind: 'days', values: [30, 60, 90, 180] },
}

/** Common figures to press instead of typing; they fill the field and no more. */
export function shortcuts(key: TermKey | 'max_liability', draft: TermsDraft): Shortcut[] {
  const reading = readTerms(termsColumns(draft))
  if (key === 'minimum_premium') {
    const expected = reading.expectedPremium
    return expected
      ? [70, 80, 90].map((p) => ({ key: String(p), value: String(Math.round((expected * p) / 100)), kind: 'ofExpected', figure: p }))
      : []
  }
  if (key === 'max_liability') {
    if (draft.max_liability_basis === 'multiple')
      return [20, 30, 40].map((m) => ({ key: String(m), value: String(m), kind: 'timesPremium', figure: m }))
    const base = reading.minimumPremium
    return base ? [20, 30, 40].map((m) => ({ key: String(m), value: String(Math.round(base * m)), kind: 'timesPremium', figure: m })) : []
  }
  const fixed = FIXED[key]
  return fixed ? fixed.values.map((v) => ({ key: String(v), value: String(v), kind: fixed.kind, figure: v })) : []
}

/** What an empty term is drafted as: the usual figure of the shortcuts. */
export const USUAL_TERMS = {
  insured_percentage: '85',
  max_payment_terms_days: '90',
  max_extension_period_days: '60',
  waiting_period_days: '180',
} as const satisfies Partial<Record<TermKey, string>>
export const USUAL_LIABILITY_MULTIPLE = '30'

/** The draft of a submission's terms (owner, 2026-12-31): only what is still
 * empty is filled in, and the rate and the minimum premium from the tariff. */
export function fillTerms(
  start: TermsDraft,
  tariff: { technical_rate: number | string | null; minimum_premium: number | string | null } | null,
): TermsDraft {
  const out = { ...start }
  for (const [key, usual] of Object.entries(USUAL_TERMS) as [keyof typeof USUAL_TERMS, string][]) if (!out[key]) out[key] = usual
  if (!out.max_liability_value) {
    out.max_liability_basis = 'multiple'
    out.max_liability_value = USUAL_LIABILITY_MULTIPLE
  }
  if (!out.premium_rate_pct && Number(tariff?.technical_rate) > 0) out.premium_rate_pct = String(tariff?.technical_rate)
  if (!out.minimum_premium && Number(tariff?.minimum_premium) > 0) out.minimum_premium = String(tariff?.minimum_premium)
  return out
}

export function sameFigure(a: string, b: string): boolean {
  const x = parseAmount(a)
  return x !== null && x === parseAmount(b)
}
