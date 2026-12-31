import { describe, expect, it } from 'vitest'

import { GRADE_CODES } from '../../../lib/gradeCatalogue'
import type { Evidence } from './evidence'
import { draftReason, ratingDraft } from './draft'
import type { RatingDraftFacts } from './draft'
import { DEFAULT_WEIGHTS, overallReasonsFor, PILLAR_REASONS, PILLARS, scorecardProblems, weightedGrade } from './scorecard'

const e = (key: string, value: number | null): Evidence => ({ key, value, format: 'ratio' })
const base: RatingDraftFacts = {
  evidence: {
    general: [e('age', 12)],
    balance_sheet: [e('equityRatio', 0.45), e('debtToEquity', 0.3), e('currentRatio', 2.4)],
    profit_loss: [e('netMargin', 0.08), e('revenueChange', 0.15), e('interestCover', 9)],
    payment: [e('openOverdues', 0), e('allOverdues', 0), e('claims', 0)],
  },
  engine: { general: 'B1', balance_sheet: 'A3', profit_loss: 'B2' },
  previous: null,
  recordKnown: true,
  everCovered: true,
  staleStatements: false,
  sectorGrade: 'B',
}
const draft = (patch: Partial<RatingDraftFacts> = {}) => ratingDraft(DEFAULT_WEIGHTS, { ...base, ...patch }, (p) => `figures ${p}`)

describe('the drafted scorecard', () => {
  it('can be sent as it stands', () => {
    const { pillars } = draft()
    const weighted = weightedGrade(pillars)!
    expect(scorecardProblems(pillars, weighted.grade, overallReasonsFor(weighted.grade, weighted.grade)[0].code)).toEqual([])
  })

  it('reads payment from our own record, the worst fact first', () => {
    const paid = (open: number, all: number, claims: number) =>
      draft({ evidence: { ...base.evidence, payment: [e('openOverdues', open), e('allOverdues', all), e('claims', claims)] } }).pillars[3]
    expect(paid(1, 1, 1)).toMatchObject({ grade: 'D1', reason: 'claims_history' })
    expect(paid(1, 1, 0)).toMatchObject({ grade: 'C2', reason: 'overdue_notifications' })
    expect(paid(0, 1, 0)).toMatchObject({ grade: 'C1', reason: 'overdue_notifications' })
    expect(paid(0, 0, 0)).toMatchObject({ grade: 'B1', reason: 'no_negative_experience' })
  })

  it('says nothing about payment without experience or an unread record', () => {
    expect(draft({ everCovered: false }).pillars[3]).toMatchObject({ grade: null, weight: 0, reason: null })
    expect(draft({ recordKnown: false }).pillars[3].grade).toBeNull()
  })

  it('falls back on the last scorecard, words included, and names its source', () => {
    const previous = { pillars: [{ pillar: 'general' as const, grade: 'C1', weight: 100, reason: 'opaque_ownership', comment: 'Owner unknown' }] }
    const { pillars, sources } = draft({ engine: {}, everCovered: false, previous })
    expect(pillars[0]).toMatchObject({ grade: 'C1', weight: 100, reason: 'opaque_ownership', comment: 'Owner unknown' })
    expect(sources).toEqual({ general: 'previous' })
  })

  it('leaves the form empty when nothing is known', () => {
    expect(draft({ engine: {}, everCovered: false }).pillars.every((p) => p.grade === null)).toBe(true)
  })

  it('never explains a weak grade by a strength, nor a good one by a weakness', () => {
    const poor = { ...base, evidence: { ...base.evidence, balance_sheet: [e('equityRatio', -0.1), e('debtToEquity', -4), e('currentRatio', 0.5)] } }
    for (const f of [base, poor]) {
      for (const pillar of PILLARS) {
        for (const [i, grade] of GRADE_CODES.entries()) {
          const polarity = PILLAR_REASONS[pillar].find((r) => r.code === draftReason(pillar, grade, f))?.polarity
          expect(polarity).toBeDefined()
          if (i + 1 >= 6) expect(polarity).not.toBe('pos')
          if (i + 1 <= 4) expect(polarity).not.toBe('neg')
        }
      }
    }
  })
})
