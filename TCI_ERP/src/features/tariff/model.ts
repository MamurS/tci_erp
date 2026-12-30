/**
 * The technical rate as the database calculates it (tci.tariff_quote, 0120):
 * its shape and how it is shown. The arithmetic is NOT restated here — the
 * screen asks the database with the terms being typed.
 */

import { actsAs } from '../../lib/roleGrouping'
import type { Acting } from '../../lib/roleGrouping'
import type { UserRole } from '../../lib/roles'
import type { BadgeTone } from '../../components/ui'
import type { TermsColumns, TermsDraft } from '../policies/terms/model'

export type TariffScope = 'submission' | 'policy'

/** Who sees what the cover should cost; who keeps a calculation. */
export const TARIFF_READERS: readonly UserRole[] = ['commercial_underwriter', 'sales', 'admin']
export const mayKeepTariff = (acting: Acting) => actsAs(acting, 'commercial_underwriter')

export const VERDICTS = ['enough', 'thin', 'short'] as const
export type Verdict = (typeof VERDICTS)[number]
export const VERDICT_TONE: Record<Verdict, BadgeTone> = { enough: 'pos', thin: 'warn', short: 'neg' }

/** What the rate is made of, in the order it is added up. */
export const PARTS = ['loss', 'safety', 'reinsurance', 'expenses', 'acquisition', 'profit', 'floor'] as const
export type Part = (typeof PARTS)[number]

export const BUYER_STATES = ['approved', 'requested', 'declined', 'blocked', 'no_rate'] as const
export type BuyerState = (typeof BUYER_STATES)[number]

export const OCCASIONS = ['kept', 'review_finished', 'policy_started'] as const
export type Occasion = (typeof OCCASIONS)[number]

export const MISSING_TERMS = ['currency_code', 'estimated_annual_turnover', 'insured_percentage', 'max_payment_terms_days'] as const
export type MissingTerm = (typeof MISSING_TERMS)[number]

export interface TariffBuyer {
  entity_id: string | null
  name: string | null
  grade: string
  status: BuyerState
  /** Null for a buyer without cover. */
  limit: number | null
  loading_pct: number
  default_pct: number
  expected: number | null
}

export interface Tariff {
  currency: string | null
  missing: MissingTerm[]
  offered_rate: number | null
  technical_rate: number | null
  break_even_rate: number | null
  verdict: Verdict | null
  technical_premium: number | null
  offered_premium: number | null
  minimum_premium: number | null
  loss_ratio_pct: number | null
  parts: Record<Part, number> | null
  model: {
    turnover: number | null
    days: number | null
    outstanding: number | null
    named_debt: number
    capped: boolean
    small_debt: number
    small_expected: number | null
    small_default_pct: number
    small_uncovered: boolean
    claims_expected: number
    net: number
    rate: number | null
  }
  experience: {
    policies: number
    years: number
    covered_turnover: number | null
    incurred: number | null
    rate: number | null
    weight_pct: number
    rates_missing: number
  }
  buyers: TariffBuyer[]
}

export interface KeptTariff {
  id: string
  occasion: Occasion
  note: string | null
  offered_rate: number | null
  technical_rate: number | null
  verdict: Verdict | null
  created_at: string
}

/** The terms the calculation reads, as they are typed. */
export function quoteTerms(draft: TermsDraft, columns: TermsColumns): Record<string, number | string | null> {
  return {
    currency_code: draft.currency_code || null,
    insured_percentage: columns.insured_percentage,
    nql_amount: columns.nql_amount,
    deductible_each_loss: columns.deductible_each_loss,
    aggregate_first_loss: columns.aggregate_first_loss,
    max_liability_amount: columns.max_liability_amount,
    max_liability_premium_multiple: columns.max_liability_premium_multiple,
    minimum_premium: columns.minimum_premium,
    estimated_annual_turnover: columns.estimated_annual_turnover,
    premium_rate_pct: columns.premium_rate_pct,
    discretionary_limit: columns.discretionary_limit,
    max_payment_terms_days: columns.max_payment_terms_days,
  }
}

/** The rates on one line from zero, as shares of its length: a third of room
 * after the largest, so no mark sits on the edge. */
export function rateScale(tariff: Pick<Tariff, 'offered_rate' | 'technical_rate' | 'break_even_rate'>) {
  const { offered_rate: offered, technical_rate: technical, break_even_rate: even } = tariff
  if (technical === null || even === null || !(technical > 0)) return null
  const end = Math.max(technical, Math.min(offered ?? 0, technical * 2.5)) * 1.3
  return {
    even: Math.min(even, technical) / end,
    technical: technical / end,
    offered: offered === null ? null : Math.min(offered / end, 1),
  }
}

/** The shares of the technical rate that are not nothing. */
export function rateParts(parts: Record<Part, number> | null): { part: Part; rate: number; share: number }[] {
  if (!parts) return []
  const total = PARTS.reduce((sum, p) => sum + parts[p], 0)
  if (!(total > 0)) return []
  return PARTS.filter((p) => parts[p] / total >= 0.0005).map((part) => ({ part, rate: parts[part], share: parts[part] / total }))
}

// ---------------------------------------------------------------------------
// Assumptions
// ---------------------------------------------------------------------------

export const DEFAULT_GRADES = ['A1', 'A2', 'A3', 'B1', 'B2', 'C1', 'C2', 'D1', 'D2', 'D3', 'unrated', 'small'] as const
export type DefaultGrade = (typeof DEFAULT_GRADES)[number]
export const LOSS_ASSUMPTIONS = ['usage_pct', 'recovery_pct', 'experience_years', 'credibility_years'] as const
export const RATE_ASSUMPTIONS = [
  'safety_pct', 'reinsurance_pct', 'expense_pct', 'acquisition_pct', 'profit_pct', 'minimum_rate_pct', 'minimum_share_pct',
] as const
export type TariffAssumptions = { default_pct: Record<DefaultGrade, number> } & Record<
  (typeof LOSS_ASSUMPTIONS)[number] | (typeof RATE_ASSUMPTIONS)[number],
  number
>
export const MAX_LOADINGS_PCT = 80

/** The mirror of tci.tariff_assumptions_valid: greys out «Save», the database refuses. */
export function assumptionsValid(a: TariffAssumptions): boolean {
  const within = (v: number, lo: number, hi: number) => Number.isFinite(v) && v >= lo && v <= hi
  const rated = DEFAULT_GRADES.slice(0, 7).map((g) => a.default_pct[g])
  return (
    rated.every((v, i) => within(v, i === 0 ? 0 : rated[i - 1]!, 100)) &&
    within(a.default_pct.unrated, 0, 100) &&
    within(a.default_pct.small, 0, 100) &&
    within(a.usage_pct, 0, 100) && a.usage_pct > 0 &&
    (['recovery_pct', 'safety_pct', 'expense_pct', 'acquisition_pct', 'reinsurance_pct', 'profit_pct', 'minimum_share_pct'] as const).every(
      (k) => within(a[k], 0, 100),
    ) &&
    within(a.minimum_rate_pct, 0, 10) &&
    a.expense_pct + a.acquisition_pct + a.reinsurance_pct + a.profit_pct <= MAX_LOADINGS_PCT &&
    within(a.experience_years, 1, 10) &&
    within(a.credibility_years, 1, 50)
  )
}
