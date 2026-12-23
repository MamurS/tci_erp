import { describe, expect, it } from 'vitest'

import MIGRATION from '../../../../supabase/migrations/0102_policy_endorsements.sql?raw'
import en from '../../../i18n/locales/en.json'
import ru from '../../../i18n/locales/ru.json'
import uz from '../../../i18n/locales/uz.json'
import {
  ENDORSABLE_TERMS,
  ENDORSEMENT_STATUSES,
  TERM_KEYS,
  changeRows,
  changedTerms,
  firstPeriodUnder,
  formatTerm,
  mayEndorse,
} from './model'

const lookup = (locale: unknown, key: string) =>
  key.split('.').reduce<unknown>((at, part) => (at as Record<string, unknown> | undefined)?.[part], locale)

describe('contract with migration 0102', () => {
  it('offers exactly the terms the database endorses', () => {
    const body = MIGRATION.slice(MIGRATION.indexOf('create function tci.endorsable_terms()'))
    const list = body.slice(body.indexOf('select array['), body.indexOf(']', body.indexOf('select array[')))
    expect([...list.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort()).toEqual([...TERM_KEYS].sort())
  })

  it('knows the statuses and which policies are endorsed', () => {
    expect(MIGRATION).toContain(`as enum (${ENDORSEMENT_STATUSES.map((s) => `'${s}'`).join(', ')})`)
    expect(MIGRATION).toContain("if v_policy.status not in ('active', 'suspended') then")
    expect((['draft', 'active', 'suspended', 'expired', 'cancelled', 'annulled'] as const).filter(mayEndorse)).toEqual([
      'active',
      'suspended',
    ])
  })

  it('dates each reader as the help says', () => {
    expect(MIGRATION).toContain('tci.policy_terms_at(v_dec.policy_id, v_dec.period_start)')
    expect(MIGRATION).toContain('tci.policy_terms_at(v_claim.policy_id, v_inv.shipment_date)')
    expect(MIGRATION).toContain('tci.policy_terms_at(n.policy_id, n.first_due_date)')
  })

  it('names every term in the three languages', () => {
    for (const locale of [en, ru, uz])
      for (const key of TERM_KEYS) expect(lookup(locale, ENDORSABLE_TERMS[key].label), key).toBeTruthy()
  })
})

describe('changes', () => {
  const policy = { insured_percentage: 90, nql_amount: '0.00', deductible_each_loss: null, expiry_date: '2027-06-30' }

  it('sends only what differs, whatever the notation of the number', () => {
    expect(
      changedTerms(policy, {
        insured_percentage: 90,
        nql_amount: 0,
        deductible_each_loss: null,
        expiry_date: '2027-06-30',
      }),
    ).toEqual({})
    expect(changedTerms(policy, { insured_percentage: 85, deductible_each_loss: 500, expiry_date: '2027-07-31' })).toEqual({
      insured_percentage: 85,
      deductible_each_loss: 500,
      expiry_date: '2027-07-31',
    })
    // zero is a value, not «no deductible»
    expect(changedTerms(policy, { deductible_each_loss: 0 })).toEqual({ deductible_each_loss: 0 })
  })

  it('reads in the order of the terms', () => {
    expect(changeRows({ expiry_date: { from: 'a', to: 'b' }, insured_percentage: { from: 90, to: 85 } }).map((r) => r.term)).toEqual([
      'insured_percentage',
      'expiry_date',
    ])
  })

  it('writes each kind of value', () => {
    const t = (key: string, values?: Record<string, unknown>) => `${key}:${Object.values(values ?? {}).join()}`
    expect(formatTerm('insured_percentage', 85, 'USD', 'en', t)).toBe('85%')
    expect(formatTerm('minimum_premium', '15000.00', 'USD', 'en', t)).toBe('15,000 USD')
    expect(formatTerm('deductible_each_loss', null, 'USD', 'en', t)).toBe('—')
    expect(formatTerm('waiting_period_days', 180, 'USD', 'en', t)).toBe('policies.terms.days:180')
  })
})

describe('the first declaration period under new terms', () => {
  it('is the period beginning on that day, else the next one', () => {
    expect(firstPeriodUnder('2026-12-01', 'monthly')).toBe('2026-12-01')
    expect(firstPeriodUnder('2026-12-23', 'monthly')).toBe('2027-01-01')
    expect(firstPeriodUnder('2026-10-01', 'quarterly')).toBe('2026-10-01')
    expect(firstPeriodUnder('2026-11-01', 'quarterly')).toBe('2027-01-01')
  })
})
