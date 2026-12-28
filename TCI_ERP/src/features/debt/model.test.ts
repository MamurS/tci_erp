import { describe, expect, it } from 'vitest'

import M135 from '../../../supabase/migrations/0135_buyer_debt.sql?raw'
import en from '../../i18n/locales/en.json'
import ru from '../../i18n/locales/ru.json'
import uz from '../../i18n/locales/uz.json'
import { pastedBuyers } from '../requests/packageRows'
import {
  buyerDebtSummary,
  countDebts,
  DEBT_FILTERS,
  debtRowProblem,
  debtsToSend,
  debtTotals,
  earliestDay,
  fillFromList,
  isSilent,
  MAX_DEBT_ROWS,
  monthEndBefore,
  reportsDue,
  startingRows,
  usedShare,
} from './model'
import type { StaffDebt } from './model'

const TODAY = '2026-12-28'
const debt = (o: Partial<StaffDebt> = {}): StaffDebt => ({
  policy_id: 'p', policy_number: 'TCI-1', policyholder_id: 'h', policyholder_name: 'H', buyer_id: 'b', buyer_name: 'Buyer', buyer_country: 'KZ',
  currency_code: 'USD', outcome: 'approved', limit_amount: 100, cover: 100, outstanding: 50, overdue: 0, as_of: '2026-12-01', reported_via: 'portal',
  before_amount: null, before_on: null, over_limit: 0, rate_uzs: 10, request_id: 'r', decision_id: 'd', ...o,
})

describe('what is known', () => {
  it('a buyer never reported, left out or reported long ago is silent, never zero', () => {
    expect(isSilent(debt({ outstanding: null, as_of: null }), TODAY)).toBe(true)
    expect(isSilent(debt({ as_of: '2026-11-12' }), TODAY)).toBe(true)
    expect(isSilent(debt({ as_of: '2026-11-13' }), TODAY)).toBe(false)
    expect(isSilent(debt({ outstanding: 0 }), TODAY)).toBe(false)
  })
  it('has no share without cover', () => {
    expect(usedShare(debt())).toBe(0.5)
    expect(usedShare(debt({ cover: null }))).toBeNull()
    expect(usedShare(debt({ cover: 0 }))).toBeNull()
  })
  it('counts each filter; the discretionary limit is never «hardly used»', () => {
    const rows = [
      debt({ outstanding: 130, over_limit: 30 }), debt({ outstanding: 80 }), debt({ outstanding: 19, overdue: 4 }),
      debt({ limit_amount: null, cover: 100, outstanding: 1, outcome: null }), debt({ outstanding: null, as_of: null }),
    ]
    expect(countDebts(rows, TODAY)).toEqual({ all: 5, over: 1, high: 1, low: 1, overdue: 1, silent: 1 })
  })
})

describe('totals', () => {
  it('adds in UZS, counts a missing rate, and never lets an excess hide unused limits', () => {
    expect(debtTotals([debt({ outstanding: 200, over_limit: 100 }), debt({ outstanding: 0 }), debt({ rate_uzs: null }), debt({ outstanding: null })])).toEqual({
      debtUzs: 2000, overdueUzs: 0, overUzs: 1000, usedPct: 50, missingRates: 1,
    })
  })
  it('says how much of the limits is used only when every limit has a fresh report', () => {
    expect(buyerDebtSummary([debt({ outstanding: 10 })], TODAY)).toMatchObject({ uzs: 100, usedPct: 10, overLimits: 0, asOf: '2026-12-01' })
    expect(buyerDebtSummary([debt({ outstanding: 10 }), debt({ outstanding: null, as_of: null })], TODAY).usedPct).toBeNull()
    expect(buyerDebtSummary([], TODAY)).toEqual({ uzs: null, asOf: null, overLimits: 0, usedPct: null })
  })
})

describe('when a report is due', () => {
  it('after a month has ended, for policies with limits', () => {
    expect(monthEndBefore('2027-01-05')).toBe('2026-12-31')
    expect(monthEndBefore(TODAY)).toBe('2026-11-30')
    expect(reportsDue([debt({ as_of: '2026-11-30' })], TODAY)).toEqual([])
    expect(reportsDue([debt({ as_of: '2026-11-29' })], TODAY)).toEqual([{ policy_id: 'p', policy_number: 'TCI-1', date: '2026-11-30' }])
    expect(reportsDue([debt({ limit_amount: null, as_of: null })], TODAY)).toEqual([])
  })
})

describe('the form', () => {
  it('starts with every buyer and no amounts, and sends only what was filled', () => {
    const rows = startingRows([debt(), debt({ policy_id: 'other', buyer_id: 'x' })], 'p')
    expect(rows).toEqual([{ entity_id: 'b', name: 'Buyer', limit: 100, last: 50, outstanding: '', overdue: '' }])
    expect(debtsToSend(rows)).toEqual([])
    expect(debtsToSend([{ ...rows[0], outstanding: '0' }])).toEqual([{ entity_id: 'b', outstanding: 0, overdue: 0 }])
  })
  it('refuses a past-due part larger than the debt', () => {
    expect(debtRowProblem({ outstanding: '10', overdue: '11' })).toBe('overdueMore')
    expect(debtRowProblem({ outstanding: '', overdue: '1' })).toBe('overdueAlone')
    expect(debtRowProblem({ outstanding: '10', overdue: '10' })).toBeNull()
  })
  it('takes a pasted list: known filled, others added, unknown named, twice added up', () => {
    const list = pastedBuyers('Байер\tЗадолженность\tПросрочено\nBuyer\t1 000\t100\nBuyer\t500\t\nOther\t0\t0\nNobody\t5\t', 'debts')
    const next = fillFromList(startingRows([debt()], 'p'), list, (r) =>
      r.name === 'Buyer' ? { id: 'b', name: 'Buyer' } : r.name === 'Other' ? { id: 'o', name: 'Other LLC' } : null)
    expect(debtsToSend(next.rows)).toEqual([{ entity_id: 'b', outstanding: 1500, overdue: 100 }, { entity_id: 'o', outstanding: 0, overdue: 0 }])
    expect(next.unknown).toEqual(['Nobody'])
  })
  it('without a heading the second figure is what is past due, never days', () => {
    const [row] = pastedBuyers('Alpha LLC\t123456789\t5000\t60\nBeta LLC\t987654321\t7000\t30', 'debts')
    expect(row).toMatchObject({ name: 'Alpha LLC', registrationNumber: '123456789', amount: 5000, overdue: 60 })
  })
})

describe('mirrors 0135', () => {
  it('the bounds and the day', () => {
    expect(M135).toContain(`at most ${MAX_DEBT_ROWS} rows`)
    expect(M135).toContain('366')
    expect(earliestDay(TODAY)).toBe('2025-12-27')
  })
  it('has words for every filter in each language', () => {
    for (const l of [en, ru, uz]) expect(Object.keys(l.debt.filters)).toEqual([...DEBT_FILTERS])
  })
})
