import { describe, expect, it } from 'vitest'

import MIGRATION from '../../../supabase/migrations/0113_reinsurance_accounts.sql?raw'
import {
  ACCOUNT_ITEMS,
  directionOf,
  groupLines,
  openBalances,
  otherLines,
  splitBalance,
  totalsOf,
} from './accounts'
import type { Account, AccountShare } from './accounts'

const line = (
  item: 'premium' | 'commission' | 'claim_paid' | 'recovery',
  amount: number | null,
  currency_code = 'USD',
) => ({
  item,
  currency_code,
  amount_treaty: amount,
})
const PANEL = [
  { name: 'a', share_pct: 33.333, is_lead: true },
  { name: 'b', share_pct: 33.333, is_lead: false },
  { name: 'c', share_pct: 33.334, is_lead: false },
]

describe('technical accounts', () => {
  it('takes commission and claims off the premium, as 0113 does', () => {
    const t = totalsOf([
      line('premium', 4800),
      line('commission', 1200),
      line('claim_paid', 40000),
      line('recovery', 4000),
    ])
    expect(t.balance).toBe(-32400)
    expect(directionOf(t.balance)).toBe('they_pay')
    expect(MIGRATION).toContain(
      "case when l.item in ('commission', 'claim_paid') then -l.amount_treaty else l.amount_treaty end",
    )
    expect(MIGRATION).toContain(
      `check (item in (${ACCOUNT_ITEMS.map((i) => `'${i}'`).join(', ')}))`,
    )
  })

  it('names a currency without a rate instead of counting it as nothing', () => {
    expect(
      totalsOf([line('premium', null, 'KZT'), line('commission', null, 'KZT')]).missingRates,
    ).toEqual(['KZT'])
  })

  it('splits a balance to the cent, the leader taking the rounding', () => {
    for (const balance of [100, -100, 0.01, -33.35]) {
      const parts = splitBalance(balance, PANEL).map((p) => p.part)
      expect(Math.round(parts.reduce((a, b) => a + b, 0) * 100) / 100).toBe(balance)
    }
    expect(MIGRATION).toContain(
      'case when s.is_lead then s.balance - sum(s.part) over w + s.part else s.part end',
    )
  })

  it('refuses a half-filled other item and skips an empty one', () => {
    expect(otherLines([{ description: 'Charges', amount: '' }], 'USD')).toBeNull()
    expect(otherLines([{ description: '', amount: '5' }], 'USD')).toBeNull()
    expect(otherLines([{ description: ' ', amount: '' }], 'USD')).toEqual([])
    expect(
      otherLines([{ description: 'Charges', amount: '-12.5' }], 'USD')?.[0]?.amount_treaty,
    ).toBe(-12.5)
  })

  it('adds up what is open per reinsurer and currency, settled and cancelled left out', () => {
    const share = (outstanding: number) =>
      ({ entity_id: 'r', name: 'R', outstanding }) as AccountShare
    const account = (state: Account['state'], outstanding: number, currency_code = 'USD') =>
      ({ state, currency_code, shares: [share(outstanding)] }) as Account
    expect(
      openBalances([
        account('open', 100),
        account('overdue', -30),
        account('settled', 0),
        account('cancelled', 500),
        account('open', 7, 'EUR'),
      ]),
    ).toMatchObject([
      { currency_code: 'EUR', outstanding: 7, overdue: false },
      { currency_code: 'USD', outstanding: 70, overdue: true },
    ])
  })

  it('groups lines in the order of a statement', () => {
    expect(groupLines([line('claim_paid', 1), line('premium', 1)]).map((g) => g.item)).toEqual([
      'premium',
      'claim_paid',
    ])
  })
})
