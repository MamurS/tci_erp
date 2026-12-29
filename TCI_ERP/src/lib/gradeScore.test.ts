import { describe, expect, it } from 'vitest'

import MIGRATION from '../../supabase/migrations/0154_current_rating_score.sql?raw'
import { gradeText, scoreOf } from './gradeScore'

const engine = { rating_grade: 'B2', engine_grade: 'B2', rating_score: '43.4' }

describe('the score beside a grade', () => {
  it('is the one that belongs to the grade in force', () => {
    expect(scoreOf(engine)).toBe(43.4)
    expect(scoreOf({ ...engine, calculation_trace: { rating: { effective_score: 48 } } })).toBe(48)
    expect(scoreOf({ ...engine, rating_grade: 'C1' })).toBeNull()
    expect(scoreOf({ rating_grade: 'C1', engine_grade: null, rating_score: null })).toBeNull()
    expect(scoreOf(undefined)).toBeNull()
  })
  it('is written after the grade, or not at all', () => {
    expect(gradeText('B2', 43.4)).toBe('B2 · 43')
    expect(gradeText('D', null)).toBe('D')
  })
  it('follows the rule of the view', () => {
    expect(MIGRATION).toContain('CASE WHEN a.rating_grade = a.engine_grade')
    expect(MIGRATION).toContain("COALESCE((a.calculation_trace #>> ''{rating,effective_score}'')::numeric, a.rating_score)")
  })
})
