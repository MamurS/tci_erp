import { describe, expect, it } from 'vitest'

import ENGINE from '../../../../credit_engine/src/credit_engine/limits.py?raw'
import { DOSSIER_RULES, dossierPoints } from './dossier'
import type { DossierFacts, DossierYear } from './dossier'
import en from '../../i18n/locales/en.json'

const year = (o: Partial<DossierYear>): DossierYear => ({
  year: 2025, currency: 'UZS', revenue: 100, netProfit: 5, equityRatio: 0.2, payablesDays: 40, cashCover: null, ...o,
})
const facts = (o: Partial<DossierFacts>): DossierFacts => ({
  years: [], latestPeriodEnd: '2025-12-31', audited: true, freeZone: false, ownersKnown: false, sectorGrade: null,
  sectorOutlook: null, limitOutdated: false, grades: ['B1'], openOverdues: [], resolvedOverdues: 0, debt: { overLimits: 0, usedPct: null },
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
    expect(keys({ debt: { overLimits: 2, usedPct: null } })).toContain('against:debtOverLimit')
    expect(keys({ debt: { overLimits: 0, usedPct: 19 } })).toContain('against:limitUnused')
    expect(keys({ debt: { overLimits: 0, usedPct: 20 } })).toEqual(['for:cleanRecord'])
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
    expect(keys({ grades: ['A3', 'B2'] })).toContain('for:upgraded')
    expect(keys({ grades: [] })).toContain('against:unrated')
    expect(keys({ requested: 100, recommended: 100 })).toContain('for:withinRecommended')
    expect(keys({ requested: 101, recommended: 100 })).toContain('against:aboveRecommended')
  })
  it('the weak free-zone trader has its objections (2026-12-28)', () => {
    const years = [
      year({ netProfit: 1834, equityRatio: 0.3, cashCover: 0.18 }),
      year({ year: 2024, netProfit: 1797, equityRatio: 0.3 }),
      year({ year: 2023, netProfit: 7970, equityRatio: 0.42 }),
    ]
    const found = keys({
      years, audited: false, freeZone: true, sectorGrade: 'C', sectorOutlook: 'negative',
      limitOutdated: true, requested: 200, recommended: 1540,
    })
    expect(found).toEqual([
      'against:unaudited', 'against:profitFell', 'against:equityMelted', 'against:cashShort', 'against:freeZone',
      'against:sectorC', 'against:sectorOutlook', 'against:oldLimit', 'for:cleanRecord',
    ])
    expect(keys({ freeZone: true, ownersKnown: true })).not.toContain('against:freeZone')
  })
  it('measures falls as the engine does', () => {
    expect(ENGINE).toContain(`profit_fall: float = ${DOSSIER_RULES.profitFallPct}`)
    expect(ENGINE).toContain(`equity_ratio_fall: float = ${DOSSIER_RULES.equityFall}`)
  })
  it('every point has its words', () => {
    const src = Object.keys(en.limits.dossier.points).map((k) => k.replace(/_(one|other)$/, ''))
    for (const k of ['openOverdues','openClaims','pastClaims','revocations','pastOverdues','cleanRecord','noStatements','staleStatements','loss','profitable','negativeEquity','thinEquity','strongEquity','revenueFell','revenueGrew','paysLater','unaudited','profitFell','equityMelted','cashShort','freeZone','sectorC','sectorD','sectorOutlook','oldLimit','unrated','downgraded','upgraded','aboveRecommended','withinRecommended'])
      expect(src).toContain(k)
  })
})
