import { describe, expect, it } from 'vitest'

import M127 from '../../../supabase/migrations/0127_cbu_rates.sql?raw'
import { OPERATIONS_REFUSALS } from '../../lib/refusals'
import { feedState, orderCurrencies, rateDecimals, rateMove } from './model'

describe('exchange rates', () => {
  it('puts the currencies policies are written in first', () => {
    expect(orderCurrencies([{ code: 'AED' }, { code: 'EUR' }, { code: 'CHF' }, { code: 'USD' }]).map((c) => c.code)).toEqual(['USD', 'EUR', 'AED', 'CHF'])
  })

  it('says how far a rate moved, and nothing without a rate before it', () => {
    expect(rateMove({ rate: 12100, previous: 12000 })).toEqual({ amount: 100, share: 100 / 12000 })
    expect(rateMove({ rate: 12100, previous: null })).toBeNull()
    expect(rateMove({ rate: null, previous: 1 })).toBeNull()
  })

  it('shows a rate below one soum with four decimals', () => {
    expect(rateDecimals(12186.46)).toBe(2)
    expect(rateDecimals(0.471)).toBe(4)
  })

  it('calls the feed silent after three days', () => {
    const now = Date.parse('2026-12-26T06:00:00Z')
    expect(feedState(null, now)).toBe('never')
    expect(feedState('2026-12-24T01:17:00Z', now)).toBe('current')
    expect(feedState('2026-12-22T01:17:00Z', now)).toBe('silent')
  })

  it('has words for every refusal of the migration', () => {
    const raised = [...M127.matchAll(/raise exception '(fx_[a-z_]+)' using/g)].map((m) => m[1])
    // The feed's own refusals reach the service, never a screen.
    const service = ['fx_day_invalid', 'fx_rates_invalid', 'fx_rates_empty']
    const known = new Set(OPERATIONS_REFUSALS.map((r) => r.fragment))
    expect([...new Set(raised)].filter((r) => !service.includes(r) && !known.has(r))).toEqual([])
  })

  it('leaves the Central Bank rates to the service', () => {
    expect(M127).toContain('revoke insert, update, delete, truncate on tci.fx_rates from authenticated;')
  })
})
