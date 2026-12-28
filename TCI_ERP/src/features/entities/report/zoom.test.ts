import { describe, expect, it } from 'vitest'

import { MAX_FIT, SHEET_WIDTH, fitZoom, isPhone, stepZoom } from './zoom'
import { tableUnit } from './model'

describe('report zoom', () => {
  it('opens as large as the window allows, up to the cap', () => {
    expect(fitZoom(1440)).toBeCloseTo((1440 - 48) / SHEET_WIDTH)
    expect(fitZoom(1440)).toBeGreaterThan(1.7)
    expect(fitZoom(2560)).toBe(MAX_FIT)
    expect(isPhone(390)).toBe(true)
    expect(isPhone(1024)).toBe(false)
  })

  it('steps from a fitted value to the nearest step, and stops at the ends', () => {
    expect(stepZoom(1.72, 1)).toBe(1.75)
    expect(stepZoom(1.72, -1)).toBe(1.5)
    expect(stepZoom(1.5, 1)).toBe(1.75)
    expect(stepZoom(3, 1)).toBe(3)
    expect(stepZoom(0.5, -1)).toBe(0.5)
  })
})

describe('tableUnit', () => {
  it('one unit per table, from its largest figure', () => {
    expect(tableUnit([91_840_000_000, -5])).toBe(1_000_000)
    expect(tableUnit([null, -12_000_000])).toBe(1_000)
    expect(tableUnit([9_999_999, 0])).toBe(1)
    expect(tableUnit([null])).toBe(1)
  })
})
