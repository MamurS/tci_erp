import { describe, expect, it } from 'vitest'

import SQL from '../../../supabase/migrations/0138_payees_and_brokers.sql?raw'
import { OPERATIONS_REFUSALS } from '../../lib/refusals'
import { MAX_COMMISSION_PCT, byState, commissionOf, holdState, mayNameBroker, openBroker, openInUzs, paymentsOf, validCommission } from './model'
import type { Broker, BrokerAccount, BrokerPayment } from './model'

const broker = (over: Partial<Broker>): Broker => ({
  id: 'b', policy_id: 'p', insurance_request_id: null, entity_id: 'e', name: 'B', commission_pct: 10, agreement: null,
  valid_from: null, ended_on: null, replaced_at: null, end_reason: null, ...over,
})

describe('beneficiaries and brokers (0138)', () => {
  it('counts the last day in, and a replaced record out', () => {
    expect(holdState({ valid_from: '2026-01-01', ended_on: '2026-06-30' }, '2026-06-30')).toBe('live')
    expect(holdState({ valid_from: '2026-01-01', ended_on: '2026-06-30' }, '2026-07-01')).toBe('ended')
    expect(holdState({ valid_from: '2026-07-01', ended_on: null }, '2026-06-30')).toBe('coming')
    expect(holdState({ valid_from: null, ended_on: null, replaced_at: '2026-01-01T00:00:00Z' }, '2026-06-30')).toBe('ended')
  })

  it('splits what holds from what has ended', () => {
    const rows = [broker({ id: 'old', ended_on: '2026-01-31' }), broker({ id: 'now', valid_from: '2026-02-01' })]
    expect(byState(rows, '2026-03-01').current.map((r) => r.id)).toEqual(['now'])
    expect(byState(rows, '2026-03-01').ended.map((r) => r.id)).toEqual(['old'])
    expect(openBroker(rows)?.id).toBe('now')
  })

  it('restates the commission bound and the rounding of the database', () => {
    expect(SQL).toContain(`p_commission_pct not between 0 and ${MAX_COMMISSION_PCT}`)
    expect(SQL).toContain('round(s.premium * b.commission_pct / 100, 2) as commission')
    expect(commissionOf(1234.56, 12.5)).toBe(154.32)
    expect([validCommission('0'), validCommission('50'), validCommission('50.1'), validCommission('')]).toEqual([true, true, false, false])
  })

  it('lets sales name the broker on a submission only', () => {
    expect(mayNameBroker(['sales'], 'request')).toBe(true)
    expect(mayNameBroker(['sales'], 'policy')).toBe(false)
    expect(SQL).toContain("perform tci.require_role('sales', 'commercial_underwriter')")
  })

  it('adds up what is due and counts a missing rate', () => {
    const a = (over: Partial<BrokerAccount>): BrokerAccount => ({
      broker_id: 'b', broker_name: 'B', registration_number: null, currency_code: 'USD', premium: 0, commission: 0, paid: 0,
      balance: 100, policies: 1, rate_uzs: 12000, ...over,
    })
    expect(openInUzs([a({}), a({ balance: -5 }), a({ rate_uzs: null })])).toEqual({ total: 1200000, missingRates: 1 })
  })

  it('marks a payment and its reversal', () => {
    const p = (id: string, reverses_id: string | null): BrokerPayment => ({
      id, entity_id: 'b', currency_code: 'USD', amount: 1, paid_on: '2026-01-01', reference: 'R', note: null, reverses_id,
    })
    expect(paymentsOf([p('1', null), p('2', '1')], 'b', 'USD').map((x) => [x.reversed, x.reversal])).toEqual([[true, false], [false, true]])
  })

  it('has words for every refusal', () => {
    const raised = [...SQL.matchAll(/raise exception '([a-z]+_[a-z_]+):/g)].map((m) => m[1])
    const known = OPERATIONS_REFUSALS.map((r) => r.fragment)
    // broker_target is a caller's mistake; the claim's own map holds the claim ones
    expect([...new Set(raised)].filter((r) => r !== 'broker_target' && !r!.startsWith('claim_payee') && !known.includes(`${r}:`))).toEqual([])
  })
})
