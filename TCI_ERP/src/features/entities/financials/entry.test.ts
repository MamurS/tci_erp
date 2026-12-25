import { describe, expect, it } from 'vitest'
import { emptyBalanceSheet, emptyIncomeStatement } from '../types'
import type { StatementBundle } from '../types'
import { balances, fillTotals, IFRS_RULES, previousStatement, unitFactor } from './entryAids'
import { pastedValues, pasteStatement } from './pasteStatement'
import type { PasteLine } from './pasteStatement'
import { validateBalanceSheet, validateIncomeStatement } from './validation'

const LINES: PasteLine[] = [
  { key: 'a', code: '010', captions: ['Основные средства', 'Fixed assets'] },
  { key: 'b', code: '011', captions: ['Износ'], deduction: true },
  { key: 'c', code: '012', captions: ['Остаточная стоимость'] },
  { key: 'd', code: '130', captions: ['Итого по разделу I'] },
]
describe('a pasted statement', () => {
  it('is laid by line code, whatever Excel did to the zeros; the year picks the column', () => {
    const p = pasteStatement('Показатель\tКод\tНа 31.12.2023\tНа 31.12.2024\nСредства\t10\t100\t1 200\nАморт.\t11\t(20)\t(300)\nЧто-то\t999\t1\t2\nИтого\t130\t80\t900', LINES, { year: 2023 })!
    expect(p.mode).toBe('code')
    expect(p.columns.map((c) => [c.title, c.count])).toEqual([['На 31.12.2023', 3], ['На 31.12.2024', 3]])
    expect(pastedValues(p, p.suggested)).toEqual({ a: 100, b: 20, d: 80 })
    expect(pastedValues(p, [3])).toEqual({ a: 1200, b: 300, d: 900 })
    expect(p.unmatched).toEqual(['Что-то'])
  })
  it('is laid by caption, else in order from where the person stood', () => {
    expect(pastedValues(pasteStatement('Fixed assets\t5\nИзнос\t-2', LINES)!, [1])).toEqual({ a: 5, b: 2 })
    const p = pasteStatement('7\n8', LINES, { from: 'c' })!
    expect(p.mode).toBe('order')
    expect(pastedValues(p, p.suggested)).toEqual({ c: 7, d: 8 })
  })
  it('keeps an empty cell in its place when the column is laid in order', () => {
    expect(pastedValues(pasteStatement('-\t7\n\t\n-\t9', LINES)!, [1])).toEqual({ a: 7, c: 9 })
  })
  it('takes income and expense from their two columns', () => {
    const p = pasteStatement('010\t1\t\t5\t\n011\t\t2\t\t6\n012\t3\t\t7\t', LINES)!
    expect(p.suggested).toEqual([3, 4])
    expect(pastedValues(p, p.suggested)).toEqual({ a: 5, b: 6, c: 7 })
  })
  it('says nothing was found', () => expect(pasteStatement('hello\nworld', LINES)).toBeNull())
})

describe('totals the form adds up', () => {
  it('agree with the checks, and a typed total is kept and carried up', () => {
    const bs = { ...emptyBalanceSheet(), inventories: 10, cash_and_equivalents: 5, total_non_current_assets: 100, share_capital: 60, trade_payables: 55 }
    const filled = { ...bs, ...fillTotals(IFRS_RULES, bs as never) }
    expect(filled).toMatchObject({ total_current_assets: 15, total_assets: 115, total_equity_and_liabilities: 115, total_non_current_assets: 100, total_non_current_liabilities: null })
    expect(validateBalanceSheet(filled)).toEqual([])
    const is = { ...emptyIncomeStatement(), revenue: 100, cost_of_sales: 60, administrative_expenses: 10, finance_costs: 5, income_tax: 3 }
    const done = { ...is, ...fillTotals(IFRS_RULES, is as never) }
    expect(done).toMatchObject({ gross_profit: 40, operating_profit: 30, profit_before_tax: 25, net_profit: 22 })
    expect(validateIncomeStatement(done)).toEqual([])
  })
  it('knows when both sides agree', () => {
    expect(balances({ assets: 10, funding: null })).toBeNull()
    expect(balances({ assets: 10, funding: 10.9 })).toBe(true)
    expect(balances({ assets: 10, funding: 12 })).toBe(false)
  })
})

it('compares with the latest earlier statement of the same form and currency', () => {
  const s = (id: string, year: number, over = {}) => ({ id, fiscal_year: year, fiscal_quarter: null, statement_kind: 'annual', currency_code: 'UZS', accounting_basis: 'local', template_id: 't', ...over }) as unknown as StatementBundle
  const now = { kind: 'annual', year: 2025, quarter: null, currency: 'UZS', basis: 'local', frameworkCode: 'UZ_NAS' }
  const of = () => 'UZ_NAS'
  expect(previousStatement([s('1', 2023), s('2', 2024), s('3', 2024, { currency_code: 'USD' }), s('4', 2026)], now, of)?.id).toBe('2')
  expect(previousStatement([s('1', 2023)], { ...now, frameworkCode: 'RU_RAS' }, of)).toBeNull()
  expect(unitFactor('millions', 'thousands')).toBe(1000)
})
