import { describe, expect, it } from 'vitest'

import { dossierPoints } from './dossier'
import type { DossierFacts, DossierYear } from './dossier'
import en from '../../i18n/locales/en.json'

const year = (o: Partial<DossierYear>): DossierYear => ({
  year: 2025, currency: 'UZS', revenue: 100, netProfit: 5, equityRatio: 0.2, payablesDays: 40, ...o,
})
const facts = (o: Partial<DossierFacts>): DossierFacts => ({
  years: [], latestPeriodEnd: '2025-12-31', grades: ['B1'], openOverdues: [], resolvedOverdues: 0,
  openClaims: 0, closedClaims: 0, revocations: 0, requested: null, recommended: null, today: '2026-12-23', ...o,
})
const keys = (o: Partial<DossierFacts>) => dossierPoints(facts(o)).map((p) => `${p.side}:${p.key}`)

describe('dossierPoints', () => {
  it('puts late payment first and never calls that record clean', () => {
    const points = dossierPoints(facts({ openOverdues: [{ days_past_due: 12 }, { days_past_due: 70 }], openClaims: 1 }))
    expect(points[0]).toEqual({ side: 'against', key: 'openOverdues', params: { count: 2, days: 70 } })
    expect(points.some((p) => p.key === 'cleanRecord')).toBe(false)
  })
  it('a clean record speaks for the buyer; a settled overdue account does not', () => {
    expect(keys({})).toEqual(['for:cleanRecord'])
    expect(keys({ resolvedOverdues: 1 })).toEqual(['against:pastOverdues'])
  })
  it('paying suppliers later is against, never a strength', () => {
    expect(keys({ years: [year({ payablesDays: 60 }), year({ year: 2024 })] })).toContain('against:paysLater')
  })
  it('never compares two currencies or years apart', () => {
    const fell = year({ revenue: 10 })
    expect(keys({ years: [fell, year({ year: 2024 })] })).toContain('against:revenueFell')
    expect(keys({ years: [fell, year({ year: 2024, currency: 'USD' })] })).not.toContain('against:revenueFell')
    expect(keys({ years: [fell, year({ year: 2022 })] })).not.toContain('against:revenueFell')
  })
  it('a missing profit is not a profit', () => {
    expect(keys({ years: [year({}), year({ year: 2024, netProfit: null })] })).not.toContain('for:profitable')
    expect(keys({ years: [year({ netProfit: -1 })] })).toContain('against:loss')
  })
  it('equity: negative, thin, strong', () => {
    expect(keys({ years: [year({ equityRatio: -0.1 })] })).toContain('against:negativeEquity')
    expect(keys({ years: [year({ equityRatio: 0.05 })] })).toContain('against:thinEquity')
    expect(keys({ years: [year({ equityRatio: 0.3 })] })).toContain('for:strongEquity')
  })
  it('stale statements after 18 months, none at all by name', () => {
    expect(keys({ latestPeriodEnd: '2025-06-23' })).not.toContain('against:staleStatements')
    expect(keys({ latestPeriodEnd: '2025-05-23' })).toContain('against:staleStatements')
    expect(keys({ latestPeriodEnd: null })).toContain('against:noStatements')
  })
  it('grade moves and the recommended limit (equal is within)', () => {
    expect(keys({ grades: ['C1', 'B2'] })).toContain('against:downgraded')
    expect(keys({ grades: ['A2', 'B2'] })).toContain('for:upgraded')
    expect(keys({ grades: [] })).toContain('against:unrated')
    expect(keys({ requested: 100, recommended: 100 })).toContain('for:withinRecommended')
    expect(keys({ requested: 101, recommended: 100 })).toContain('against:aboveRecommended')
  })
  it('every point has its words', () => {
    const src = Object.keys(en.limits.dossier.points).map((k) => k.replace(/_(one|other)$/, ''))
    for (const k of ['openOverdues','openClaims','pastClaims','revocations','pastOverdues','cleanRecord','noStatements','staleStatements','loss','profitable','negativeEquity','thinEquity','strongEquity','revenueFell','revenueGrew','paysLater','unrated','downgraded','upgraded','aboveRecommended','withinRecommended'])
      expect(src).toContain(k)
  })
})
