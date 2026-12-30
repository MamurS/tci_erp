import { describe, expect, it } from 'vitest'

import MIGRATION from '../../supabase/migrations/0154_current_rating_score.sql?raw'
import { gradeText, scoreOf } from './gradeScore'

const engine = { rating_grade: '5', engine_grade: '5', rating_score: '43.4' }

describe('the score beside a grade', () => {
  it('is the one that belongs to the grade in force', () => {
    expect(scoreOf(engine)).toBe(43.4)
    expect(scoreOf({ ...engine, calculation_trace: { rating: { effective_score: 48 } } })).toBe(48)
    expect(scoreOf({ ...engine, rating_grade: '6' })).toBeNull()
    expect(scoreOf({ rating_grade: '6', engine_grade: null, rating_score: null })).toBeNull()
    expect(scoreOf(undefined)).toBeNull()
  })
  it('is written after the grade, or not at all', () => {
    expect(gradeText('5', 43.4)).toBe('5 (43)')
    expect(gradeText('10', null)).toBe('10')
  })
  it('follows the rule of the view', () => {
    expect(MIGRATION).toContain('CASE WHEN a.rating_grade = a.engine_grade')
    expect(MIGRATION).toContain("COALESCE((a.calculation_trace #>> ''{rating,effective_score}'')::numeric, a.rating_score)")
  })
})
