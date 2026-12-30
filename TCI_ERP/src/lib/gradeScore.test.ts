import { describe, expect, it } from 'vitest'

import MIGRATION from '../../supabase/migrations/0155_rating_scale_of_ten.sql?raw'
import { GRADE_CODES } from './gradeCatalogue'
import { engineNumberOf, gradeNumber, gradeText, numberOf, numberRange } from './gradeScore'
import { GRADE_UPPER } from './ratingScale'

const engine = { rating_grade: 'B2', engine_grade: 'B2', rating_score: '47' }

describe('the number of a grade', () => {
  it('is what the database computes, case for case (tci.grade_number)', () => {
    const cases = [...MIGRATION.matchAll(/\('([A-D]\d)', ([\d.]+|null)(?:::numeric)?, ([\d.]+|null)(?:::numeric)?, ([\d.]+)\)/g)]
    expect(cases.length).toBe(18)
    const n = (x: string) => (x === 'null' ? null : Number(x))
    for (const [text, grade, score, average, expected] of cases) {
      expect(gradeNumber(grade!, n(score!), n(average!)), text).toBe(Number(expected))
    }
    expect(MIGRATION).toContain(`array[0, ${GRADE_UPPER.map(([, u]) => u).join(', ')}]::numeric[]`)
  })
  it('never leaves its grade', () => {
    for (let score = 0; score <= 100; score += 0.1) {
      const grade = GRADE_UPPER.find(([, u]) => score <= u)![0]
      expect(Math.floor(gradeNumber(grade, score)! + 0.5 + 1e-9), `${grade} ${score}`).toBe(GRADE_CODES.indexOf(grade) + 1)
    }
  })
  it('has the ranges the owner chose', () => {
    expect(GRADE_CODES.map(numberRange)).toEqual([
      '1.0–1.4', '1.5–2.4', '2.5–3.4', '3.5–4.4', '4.5–5.4', '5.5–6.4', '6.5–7.4', '7.5–8.4', '8.5–9.4', '9.5–10',
    ])
  })
  it('belongs to the grade in force; the engine keeps its own', () => {
    expect(numberOf({ ...engine, grade_number: '4.9' })).toBe(4.9)
    expect(numberOf(engine)).toBe(4.6)
    expect(numberOf({ ...engine, calculation_trace: { rating: { effective_score: 50.5 } } })).toBe(5)
    expect(numberOf({ ...engine, rating_grade: 'C1' })).toBe(6)
    expect(engineNumberOf({ ...engine, rating_grade: 'C1', grade_number: 6 })).toBe(4.6)
    expect(numberOf(undefined)).toBeNull()
  })
  it('is written after the grade', () => {
    expect(gradeText('B2', 4.6)).toBe('B2 · 4.6')
    expect(gradeText('B1', 4)).toBe('B1 · 4.0')
    expect(gradeText('D3', 10)).toBe('D3 · 10')
    expect(gradeText('B2', null)).toBe('B2')
  })
})
