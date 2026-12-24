import { describe, expect, it } from 'vitest'

import en from '../../../i18n/locales/en.json'
import type { StatementBundle } from '../types'
import { evidenceStatements, pillarEvidence } from './evidence'

const st = (id: string, year: number, revenue: number, o: Partial<StatementBundle> = {}): StatementBundle =>
  ({
    id,
    fiscal_year: year,
    statement_kind: 'annual',
    report_type: 'statutory',
    period_end_date: `${year}-12-31`,
    currency_code: 'UZS',
    unit: 'units',
    balance_sheets: { total_assets: 100, total_equity: 30 },
    income_statements: { revenue, net_profit: 5 },
    ...o,
  }) as unknown as StatementBundle

const facts = {
  statementId: null, foundedDate: '2016-06-01', today: '2026-12-24',
  openOverdues: 1, allOverdues: 2, claims: 0, revocations: 0,
}
const value = (rows: { key: string; value: number | null }[], key: string) => rows.find((r) => r.key === key)?.value

describe('pillarEvidence', () => {
  it('reads the latest annual statement against the year before', () => {
    const e = pillarEvidence({ ...facts, statements: [st('a', 2024, 100), st('b', 2025, 80)] })
    expect(value(e.profit_loss, 'revenueChange')).toBeCloseTo(-0.2)
    expect(value(e.balance_sheet, 'equityRatio')).toBeCloseTo(0.3)
    expect(value(e.general, 'age')).toBe(10)
    expect(value(e.payment, 'openOverdues')).toBe(1)
  })
  it('never compares two currencies', () => {
    const { before } = evidenceStatements([st('a', 2024, 100, { currency_code: 'USD' }), st('b', 2025, 80)], null)
    expect(before).toBeNull()
  })
  it('follows the statement chosen, and has no financial facts without one', () => {
    expect(evidenceStatements([st('a', 2024, 100), st('b', 2025, 80)], 'a').now?.id).toBe('a')
    const none = pillarEvidence({ ...facts, statements: [] })
    expect(none.balance_sheet).toEqual([])
    expect(none.profit_loss).toEqual([])
    expect(none.payment).toHaveLength(4)
  })
  it('has wording for every fact', () => {
    const all = Object.values(pillarEvidence({ ...facts, statements: [st('b', 2025, 80)] })).flat()
    const words = en.rating.studio.facts as Record<string, string>
    expect(all.filter((r) => !words[r.key])).toEqual([])
  })
})
