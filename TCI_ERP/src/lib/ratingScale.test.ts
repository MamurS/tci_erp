import { describe, expect, it } from 'vitest'

import TABLES from '../../../credit_engine/src/credit_engine/scoring/tables.py?raw'
import { GRADE_CODES } from './gradeCatalogue'
import { GRADE_UPPER, colorForGrade, colorForScore, gradeForScore, scaleStretches, scoreChange } from './ratingScale'

describe('ratingScale', () => {
  it('has the engine’s bounds, 10 without a stretch of its own', () => {
    const engine = [...TABLES.matchAll(/GradeBandDef\("([0-9]+)", "[^"]+", ([0-9.]+)/g)].map((m) => [m[1], Number(m[2])])
    expect(engine).toHaveLength(10)
    expect(engine.slice(0, 9)).toEqual(GRADE_UPPER.map(([code, upper]) => [code, upper]))
    expect(engine[9]).toEqual(['10', 100])
  })

  it('places a score in its grade, the bound belonging to the better one', () => {
    expect(gradeForScore(25)).toBe('1')
    expect(gradeForScore(25.1)).toBe('2')
    expect(gradeForScore(67)).toBe('7')
    expect(gradeForScore(85)).toBe('8')
    expect(gradeForScore(100)).toBe('9')
  })

  it('gives every grade a colour of its own and a score that of its grade', () => {
    expect(new Set(GRADE_CODES.map(colorForGrade)).size).toBe(10)
    expect(colorForScore(5)).toBe(colorForGrade('1'))
    expect(colorForScore(72)).toBe(colorForGrade('7'))
  })

  it('draws the whole 0–100 bar', () => {
    expect(scaleStretches().reduce((s, g) => s + g.width, 0)).toBe(100)
  })

  it('reads a higher score as a worse rating', () => {
    expect(scoreChange(78, 65)).toEqual({ delta: 13, direction: 'worse' })
    expect(scoreChange(60, 72)).toEqual({ delta: -12, direction: 'better' })
    expect(scoreChange(72, 72)).toEqual({ delta: 0, direction: 'same' })
    expect(scoreChange(72, null)).toBeNull()
  })
})
