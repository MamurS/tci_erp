import { describe, expect, it } from 'vitest'

import M124 from '../../../supabase/migrations/0124_receivables.sql?raw'
import {
  BUCKETS,
  CHANNELS,
  STATEMENT_STATUSES,
  agesInUzs,
  debtorsOf,
  disagreement,
  latestFollowups,
  mayBill,
  mayCancelBill,
  mayContact,
  owedBy,
  parseReceivableView,
  promiseBroken,
  receivableViewsFor,
  runningBalances,
  suggestedPeriod,
  waitingStatement,
} from './model'
import type { Bill, Followup, Statement } from './model'

const bill = (over: Partial<Bill>): Bill => ({
  instalment_id: Math.random().toString(),
  policy_id: 'p1',
  policy_number: 'TCI-1',
  policy_status: 'active',
  entity_id: 'e1',
  entity_name: 'Samarkand Textile',
  currency_code: 'USD',
  sequence: 1,
  origin: 'schedule',
  due_date: '2026-10-01',
  amount: 100,
  paid_amount: 0,
  outstanding: 100,
  invoice_number: 'INV-1',
  invoice_date: '2026-09-15',
  derived_status: 'overdue',
  days_overdue: 40,
  bucket: 'd60',
  rate_uzs: 12000,
  ...over,
})
const statement = (over: Partial<Statement>): Statement => ({
  id: 's1',
  statement_number: 'AS-2026-0001',
  entity_id: 'e1',
  entity_name: 'Samarkand Textile',
  currency_code: 'USD',
  period_from: '2026-01-01',
  period_to: '2026-09-30',
  figures: { opening: 0, debit: 0, credit: 0, closing: 0, lines: [] },
  closing_balance: 0,
  note: null,
  status: 'confirmed',
  insurer_name: null,
  issued_at: '2026-10-02T08:00:00Z',
  answered_at: null,
  their_balance: null,
  their_comment: null,
  ...over,
})

describe('what the database says', () => {
  it('names the ages, the channels and the states of a statement', () => {
    const view = M124.slice(M124.indexOf('create view tci.v_premium_receivables'))
    for (const b of BUCKETS) expect(view).toContain(`'${b}'`)
    expect(view).toContain('when vi.days_overdue <= 90 then')
    expect(M124).toContain(
      `check (channel in (${CHANNELS.map((c) => `'${c}'`).join(', ')}))`,
    )
    expect(M124).toContain(`in (${STATEMENT_STATUSES.map((s) => `'${s}'`).join(', ')})`)
  })

  it('lets commercial underwriting bill, sales contact and answer', () => {
    const gate = (fn: string) => {
      const at = M124.indexOf(`create function tci.${fn}(`)
      return /require_role\(([^)]*)\)/.exec(M124.slice(at))![1]
    }
    for (const fn of [
      'bill_additional_premium',
      'cancel_premium_instalment',
      'record_premium_refund',
      'issue_premium_statement',
      'cancel_premium_statement',
    ])
      expect(gate(fn), fn).toBe("'commercial_underwriter'")
    for (const fn of ['record_premium_followup', 'record_premium_statement_answer'])
      expect(gate(fn), fn).toBe("'commercial_underwriter', 'sales'")
    expect(gate('client_answer_premium_statement')).toBe("'client'")
    expect([mayBill(['commercial_underwriter']), mayBill(['sales']), mayBill(['admin'])]).toEqual([
      true,
      false,
      false,
    ])
    expect([mayContact(['sales']), mayContact(['admin'])]).toEqual([true, false])
  })
})

describe('views', () => {
  it('keep the bank statements from sales', () => {
    expect(receivableViewsFor(['sales'])).not.toContain('payments')
    expect(parseReceivableView('payments', ['sales'])).toBe('debtors')
    expect(parseReceivableView('payments', ['commercial_underwriter'])).toBe('payments')
    expect(parseReceivableView(null, ['admin'])).toBe('debtors')
  })
})

describe('debtors', () => {
  it('add up per policyholder and currency, by age, to the cent', () => {
    const rows = debtorsOf([
      bill({ outstanding: 0.1 }),
      bill({ outstanding: 0.2, policy_number: 'TCI-2' }),
      bill({ outstanding: 50, bucket: 'not_due', days_overdue: 0 }),
      bill({ outstanding: 7, currency_code: 'EUR', rate_uzs: 13000 }),
    ])
    expect(rows).toHaveLength(2)
    const usd = rows.find((r) => r.currency_code === 'USD')!
    expect(usd).toMatchObject({ outstanding: 50.3, overdue: 0.3, oldestDays: 40 })
    expect(usd.ages).toMatchObject({ not_due: 50, d60: 0.3 })
    expect(usd.policies).toEqual(['TCI-1', 'TCI-2'])
  })

  it('come by overdue amount across currencies, one without a rate on top', () => {
    const rows = debtorsOf([
      bill({ entity_id: 'a', entity_name: 'A', outstanding: 100 }),
      bill({ entity_id: 'b', entity_name: 'B', outstanding: 900000, currency_code: 'UZS', rate_uzs: 1 }),
      bill({ entity_id: 'c', entity_name: 'C', outstanding: 5, currency_code: 'GBP', rate_uzs: null }),
    ])
    expect(rows.map((r) => r.entity_name)).toEqual(['C', 'A', 'B'])
  })

  it('count a bill without a rate instead of reading it as zero', () => {
    const book = agesInUzs([bill({}), bill({ bucket: 'not_due' }), bill({ rate_uzs: null })])
    expect(book).toMatchObject({ total: 2400000, overdue: 1200000, missingRates: 1 })
  })

  it('cancel only a bill of a terminated policy, or an additional one', () => {
    expect(mayCancelBill({ policy_status: 'active', origin: 'schedule' })).toBe(false)
    expect(mayCancelBill({ policy_status: 'cancelled', origin: 'schedule' })).toBe(true)
    expect(mayCancelBill({ policy_status: 'active', origin: 'additional' })).toBe(true)
  })
})

describe('promises', () => {
  const contact = (promised_on: string | null, created_at = '1'): Followup => ({
    id: created_at,
    entity_id: 'e1',
    channel: 'call',
    contacted_on: '2026-11-01',
    note: 'x',
    promised_on,
    created_by: null,
    created_at,
  })
  it('are broken the day after, while something is overdue', () => {
    expect(promiseBroken(contact('2026-11-10'), 5, '2026-11-10')).toBe(false)
    expect(promiseBroken(contact('2026-11-10'), 5, '2026-11-11')).toBe(true)
    expect(promiseBroken(contact('2026-11-10'), 0, '2026-11-11')).toBe(false)
    expect(promiseBroken(contact(null), 5, '2026-11-11')).toBe(false)
  })
  it('only the latest contact counts', () => {
    expect(latestFollowups([contact(null, '2'), contact('2026-11-10', '1')]).get('e1')!.id).toBe('2')
  })
})

describe('statements', () => {
  it('carry the balance line by line', () => {
    const line = { on: '2026-02-01', kind: 'bill' as const, policy_number: 'p', document: null, due: null }
    expect(
      runningBalances({
        opening: 0.1,
        debit: 0.2,
        credit: 0.4,
        closing: -0.1,
        lines: [
          { ...line, debit: 0.2, credit: 0 },
          { ...line, kind: 'payment', debit: 0, credit: 0.4 },
        ],
      }),
    ).toEqual([0.3, -0.1])
  })

  it('say whose money the balance is and how far the books are apart', () => {
    expect([owedBy(1), owedBy(-1), owedBy(0)]).toEqual(['policyholder', 'insurer', 'nobody'])
    expect(disagreement({ their_balance: 90, closing_balance: 100.5 })).toBe(-10.5)
    expect(disagreement({ their_balance: null, closing_balance: 100 })).toBeNull()
  })

  it('wait one at a time per currency', () => {
    const open = statement({ status: 'disputed' })
    expect(waitingStatement([open], 'e1', 'USD')).toBe(open)
    expect(waitingStatement([open], 'e1', 'EUR')).toBeUndefined()
    expect(waitingStatement([statement({})], 'e1', 'USD')).toBeUndefined()
  })

  it('offer the period after the last agreed one, to the end of the last month', () => {
    expect(suggestedPeriod([], 'e1', 'USD', '2026-12-26')).toEqual({ from: '2026-01-01', to: '2026-11-30' })
    expect(suggestedPeriod([statement({})], 'e1', 'USD', '2026-12-26')).toEqual({
      from: '2026-10-01',
      to: '2026-11-30',
    })
    expect(suggestedPeriod([], 'e1', 'USD', '2027-01-10')).toEqual({ from: '2026-01-01', to: '2026-12-31' })
    // agreed up to the last month's end already: the days since then
    expect(
      suggestedPeriod([statement({ period_to: '2026-11-30' })], 'e1', 'USD', '2026-12-26'),
    ).toEqual({ from: '2026-12-01', to: '2026-12-26' })
  })
})
