import { describe, expect, it } from 'vitest'

import { dayPart, gradeExposure, gradeMix } from './dashboard'

describe('dayPart', () => {
  it('reads the hour in Tashkent (UTC+5)', () => {
    expect(dayPart(new Date('2026-10-19T03:00:00Z'))).toBe('morning') // 08:00
    expect(dayPart(new Date('2026-10-19T09:00:00Z'))).toBe('day') // 14:00
    expect(dayPart(new Date('2026-10-19T15:00:00Z'))).toBe('evening') // 20:00
  })
})

describe('gradeMix', () => {
  it('counts each grade of the scale, zero included, best first', () => {
    expect(gradeMix(['B1', 'B1', 'D3', 'A1', 'X9'])).toEqual([
      { grade: 'A1', count: 1 },
      { grade: 'A2', count: 0 },
      { grade: 'A3', count: 0 },
      { grade: 'B1', count: 2 },
      { grade: 'B2', count: 0 },
      { grade: 'C1', count: 0 },
      { grade: 'C2', count: 0 },
      { grade: 'D1', count: 0 },
      { grade: 'D2', count: 0 },
      { grade: 'D3', count: 1 },
    ])
  })
})

describe('gradeExposure', () => {
  it('sums exposure per grade on the gradeMix axis and keeps the unrated apart', () => {
    const grades = new Map([
      ['a', 'B1'],
      ['b', 'B1'],
      ['c', 'D3'],
    ])
    const { rows, unrated } = gradeExposure(grades, [
      { entity_id: 'a', exposure_uzs: '100' },
      { entity_id: 'b', exposure_uzs: 50 },
      { entity_id: 'c', exposure_uzs: 10 },
      { entity_id: 'x', exposure_uzs: 7 },
      { entity_id: 'a', exposure_uzs: null },
    ])
    expect(rows.find((r) => r.grade === 'B1')?.amount).toBe(150)
    expect(rows.find((r) => r.grade === 'D3')?.amount).toBe(10)
    expect(rows).toHaveLength(10)
    expect(unrated).toBe(7)
  })
})
