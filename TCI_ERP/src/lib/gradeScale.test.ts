import { describe, expect, it } from 'vitest'

import { bandForScore, gradeChange, gradeIntervals, scorePosition, zoneSegments } from './gradeScale'
import type { GradeBand } from './gradeScale'

const BANDS: GradeBand[] = [
  { code: 'A1', label_key: '', lower: 0, upper: 25, risk_coefficient: 1.2 },
  { code: 'A2', label_key: '', lower: 25, upper: 30, risk_coefficient: 1.2 },
  { code: 'A3', label_key: '', lower: 30, upper: 38, risk_coefficient: 1 },
  { code: 'B1', label_key: '', lower: 38, upper: 46, risk_coefficient: 0.85 },
  { code: 'B2', label_key: '', lower: 46, upper: 55, risk_coefficient: 0.7 },
  { code: 'C1', label_key: '', lower: 55, upper: 65, risk_coefficient: 0.4 },
  { code: 'C2', label_key: '', lower: 65, upper: 75, risk_coefficient: 0.15 },
  { code: 'D1', label_key: '', lower: 75, upper: 85, risk_coefficient: 0 },
  { code: 'D2', label_key: '', lower: 85, upper: 100, risk_coefficient: 0 },
  { code: 'D3', label_key: '', lower: 100, upper: 100, risk_coefficient: 0 },
]

describe('zoneSegments', () => {
  it('segments cover the full scale without gaps', () => {
    const segments = zoneSegments(BANDS)
    expect(segments.reduce((a, s) => a + s.widthPct, 0)).toBeCloseTo(100)
    expect(segments[0]).toMatchObject({ leftPct: 0, widthPct: 25 })
    expect(segments[8]).toMatchObject({ leftPct: 85, widthPct: 15 })
    for (let i = 1; i < segments.length; i++) {
      expect(segments[i].leftPct).toBeCloseTo(
        segments[i - 1].leftPct + segments[i - 1].widthPct,
      )
    }
  })
})

describe('gradeIntervals', () => {
  it('names the scores of every grade, from the served scale only', () => {
    expect(gradeIntervals(BANDS)).toMatchObject({ A1: '0–25', B1: '38–46', D2: '85–100', D3: '—' })
    expect(gradeIntervals(undefined)).toEqual({})
  })
})

describe('scorePosition', () => {
  it('clamps to the scale', () => {
    expect(scorePosition(52.2)).toBe(52.2)
    expect(scorePosition(-5)).toBe(0)
    expect(scorePosition(140)).toBe(100)
  })
})

describe('bandForScore', () => {
  it('upper bound is inclusive, like the engine', () => {
    expect(bandForScore(BANDS, 25)?.code).toBe('A1')
    expect(bandForScore(BANDS, 25.1)?.code).toBe('A2')
    expect(bandForScore(BANDS, 55)?.code).toBe('B2')
    expect(bandForScore(BANDS, 100)?.code).toBe('D2')
  })
})

describe('gradeChange', () => {
  it('lower score is an improvement', () => {
    const change = gradeChange(
      BANDS,
      { score: 42, grade: 'B2' },
      { score: 52, grade: 'B2' },
    )
    expect(change).toMatchObject({ scoreDelta: -10, gradeSteps: 0, improved: true })
  })

  it('grade steps count band moves', () => {
    const change = gradeChange(
      BANDS,
      { score: 60, grade: 'C1' },
      { score: 42, grade: 'B2' },
    )
    expect(change).toMatchObject({ gradeSteps: 1, improved: false })
  })

  it('null when nothing changed', () => {
    expect(
      gradeChange(BANDS, { score: 42, grade: 'B2' }, { score: 42, grade: 'B2' }),
    ).toBeNull()
  })
})
