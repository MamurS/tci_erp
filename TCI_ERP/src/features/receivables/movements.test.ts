import { describe, expect, it } from 'vitest'

import SQL from '../../../supabase/migrations/0129_bank_and_accounting.sql?raw'
import PARTIES from '../../../supabase/migrations/0138_payees_and_brokers.sql?raw'
import { FLOWS, MOVEMENT_KINDS, SHEET_COLUMNS, flowTotals, periodDates, sheetRow, validPeriod } from './movements'
import type { Movement } from './movements'

const row = (over: Partial<Movement>): Movement => ({
  movement_id: 'premium:1', kind: 'premium_payment', flow: 'received', moved_on: '2026-12-10', document: 'PO-1', counterparty: 'A', tax_id: '301234567',
  country_code: 'UZ', policy_number: 'P-1', claim_number: null, currency_code: 'USD', amount: 100, rate_uzs: 12000, amount_uzs: 1200000, note: null, ...over,
})

describe('the movements for the accounting department', () => {
  it('know every kind and flow the database writes', () => {
    const body = SQL.slice(SQL.indexOf('create function tci.accounting_movements'))
    for (const k of [...MOVEMENT_KINDS, ...FLOWS]) {
      const added = k === 'broker_commission' || k === 'broker_payment'
      expect(added ? PARTIES : body).toContain(`'${k}'`)
    }
    expect(body).toContain('p_to - p_from > 366')
  })

  it('counts periods from today, across a new year', () => {
    expect(periodDates('thisMonth', '2026-12-27')).toEqual({ from: '2026-12-01', to: '2026-12-27' })
    expect(periodDates('lastMonth', '2027-01-05')).toEqual({ from: '2026-12-01', to: '2026-12-31' })
    expect(periodDates('lastQuarter', '2027-02-05')).toEqual({ from: '2026-10-01', to: '2026-12-31' })
    expect(periodDates('lastQuarter', '2026-12-27')).toEqual({ from: '2026-07-01', to: '2026-09-30' })
    expect(validPeriod('2026-12-02', '2026-12-01')).toBe(false)
    expect(validPeriod('2025-01-01', '2026-12-01')).toBe(false)
    expect(validPeriod('', '2026-12-01')).toBe(false)
  })

  it('adds up in UZS and counts what has no rate', () => {
    const totals = flowTotals([row({}), row({ amount: -100, amount_uzs: -1200000 }), row({ amount_uzs: null }), row({ flow: 'paid', amount_uzs: 5 })])
    expect(totals.map((t) => [t.flow, t.uzs, t.count, t.missingRates])).toEqual([['accrued', 0, 0, 0], ['received', 0, 3, 1], ['paid', 5, 1, 0]])
  })

  it('puts the amount in the column of its flow and runs no formula', () => {
    const cells = sheetRow(row({ note: '=1+1' }), 'Оплата')
    expect(cells).toHaveLength(SHEET_COLUMNS.length)
    expect(cells[SHEET_COLUMNS.indexOf('received')]).toBe(100)
    expect(cells[SHEET_COLUMNS.indexOf('paid')]).toBeNull()
    expect(cells[SHEET_COLUMNS.indexOf('note')]).toBe("'=1+1")
    expect(cells[SHEET_COLUMNS.indexOf('id')]).toBe('premium:1')
  })
})
