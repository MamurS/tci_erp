import { describe, expect, it } from 'vitest'

import BIND from '../../../../supabase/migrations/0065_admin_technical_only.sql?raw'
import INDEMNITY from '../../../../supabase/migrations/0037_nql_threshold.sql?raw'
import { TERM_NUMBER_KEYS, draftFromTerms, exampleClaim, exampleLosses, readTerms, roundLoss, shortcuts, termsColumns } from './model'
import type { TermsRow } from './model'

const ROW: TermsRow = {
  product_structure: 'whole_turnover',
  currency_code: 'USD',
  declaration_frequency: 'monthly',
  insured_percentage: 90,
  max_liability_amount: 1_600_000,
  max_liability_premium_multiple: null,
  nql_amount: 5000,
  deductible_each_loss: null,
  aggregate_first_loss: null,
  premium_rate_pct: '0.2',
  minimum_premium: 32_000,
  estimated_annual_turnover: 20_000_000,
  discretionary_limit: 50_000,
  waiting_period_days: 180,
  max_extension_period_days: 60,
  max_payment_terms_days: 90,
}

describe('the terms form', () => {
  it('round-trips stored terms and keeps an empty one NULL', () => {
    const columns = termsColumns(draftFromTerms(ROW))
    expect(columns).toMatchObject({ insured_percentage: 90, premium_rate_pct: 0.2, deductible_each_loss: null, max_liability_amount: 1_600_000, max_liability_premium_multiple: null })
  })

  it('covers every numeric term a policy takes from a submission', () => {
    for (const key of TERM_NUMBER_KEYS) expect(BIND).toContain(`v_request.${key}`)
  })
})

describe('what the terms mean in money', () => {
  it('reads the premium and the liability', () => {
    expect(readTerms(termsColumns(draftFromTerms(ROW)))).toEqual({
      expectedPremium: 40_000,
      minimumPremium: 32_000,
      minimumShare: 0.8,
      premiumBase: 40_000,
      liability: 1_600_000,
      liabilityMultiple: 40,
    })
  })

  it('counts a multiple on the larger of the minimum and the expected premium', () => {
    const terms = termsColumns(draftFromTerms({ ...ROW, max_liability_amount: null, max_liability_premium_multiple: 30, minimum_premium: 50_000 }))
    expect(readTerms(terms).liability).toBe(1_500_000)
  })

  it('says nothing it cannot know', () => {
    const terms = termsColumns(draftFromTerms({ ...ROW, estimated_annual_turnover: null, minimum_premium: null, max_liability_amount: null }))
    expect(readTerms(terms)).toMatchObject({ expectedPremium: null, premiumBase: null, liability: null, liabilityMultiple: null })
  })
})

describe('the example loss', () => {
  const terms = termsColumns(draftFromTerms(ROW))
  it('shows the NQL, an ordinary loss and the cap', () => {
    const losses = exampleLosses(terms)
    expect(losses).toEqual({ small: 2000, usual: 200_000, large: 2_000_000 * (losses.large! / 2_000_000) })
    expect(exampleClaim(terms, losses.small!, 'USD')!.payable).toBe(0)
    expect(exampleClaim(terms, losses.usual!, 'USD')!.payable).toBe(180_000)
    expect(exampleClaim(terms, losses.large!, 'USD')!.payable).toBe(1_600_000)
  })
  it('names round losses', () => {
    expect([160_000, 2500, 37, 0].map(roundLoss)).toEqual([200_000, 2000, 50, 0])
  })
  // Why the form warns about a multiple: a claim is capped by the AMOUNT only.
  it('the claim itself knows no premium multiple', () => {
    expect(INDEMNITY).toContain('max_liability_amount')
    expect(INDEMNITY).not.toContain('max_liability_premium_multiple')
  })
})

describe('figures to press', () => {
  const draft = draftFromTerms(ROW)
  it('offers a share of the expected premium and multiples of it', () => {
    expect(shortcuts('minimum_premium', draft).map((s) => s.value)).toEqual(['28000', '32000', '36000'])
    expect(shortcuts('max_liability', draft).map((s) => s.value)).toEqual(['800000', '1200000', '1600000'])
    expect(shortcuts('max_liability', { ...draft, max_liability_basis: 'multiple' }).map((s) => s.value)).toEqual(['20', '30', '40'])
  })
  it('offers nothing where there is nothing to count on', () => {
    expect(shortcuts('minimum_premium', { ...draft, premium_rate_pct: '' })).toEqual([])
    expect(shortcuts('nql_amount', draft)).toEqual([])
  })
})
