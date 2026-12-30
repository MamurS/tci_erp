import { describe, expect, it } from 'vitest'

import { GRADE_CODES } from '../../lib/gradeCatalogue'
import { gradeBadgeTone, gradeKey, gradeSolid } from './gradeTone'

describe('grade colours', () => {
  it('cover every grade of the scale', () => {
    for (const code of GRADE_CODES) {
      const g = code.toLowerCase()
      expect(gradeBadgeTone(code)).toBe(
        `bg-grade-${g}-tint text-grade-${g}-deep ring-grade-${g}-line in-data-[badge-ink=white]:bg-grade-${g}-ink in-data-[badge-ink=white]:text-white in-data-[badge-ink=white]:ring-grade-${g}-ink`,
      )
      expect(gradeSolid(code)).toBe(`bg-grade-${code.toLowerCase()}`)
    }
  })
  it('read the letter of a sector by its place, anything else as neutral', () => {
    expect(gradeKey('b')).toBe('B1')
    expect(gradeKey('D')).toBe('D2')
    expect(gradeKey('d3')).toBe('D3')
    expect(gradeBadgeTone('unrated')).toBe('bg-slate-100 text-slate-700')
  })
})
