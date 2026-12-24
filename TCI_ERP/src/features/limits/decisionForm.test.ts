import { describe, expect, it } from 'vitest'

import en from '../../i18n/locales/en.json'
import { CONDITION_TEMPLATES, quickAmounts, shareChanges, validityEnd, validityPreset } from './decisionForm'
import { CONDITION_TYPES } from './types'

describe('quickAmounts', () => {
  it('offers the recommended and current limits below the request, then shares', () => {
    expect(quickAmounts(80_000, 60_000, 30_000).map((q) => [q.key, q.amount])).toEqual([
      ['recommended', 60_000], // = 75 %, offered once
      ['current', 30_000],
      ['share', 40_000],
      ['share', 20_000],
    ])
  })
  it('never offers nothing, or as much as was asked', () => {
    expect(quickAmounts(80_000, 0, 90_000).map((q) => q.key)).toEqual(['share', 'share', 'share'])
    expect(quickAmounts(80_000, 80_000, null)).toHaveLength(3)
  })
})

describe('validity', () => {
  it('ends the day before the same day', () => {
    expect(validityEnd('2026-12-24', 12)).toBe('2027-12-23')
    expect(validityEnd('2026-01-01', 3)).toBe('2026-03-31')
  })
  it('a shorter month ends on its last day', () => {
    expect(validityEnd('2026-11-30', 3)).toBe('2027-02-28')
    expect(validityEnd('2026-08-31', 6)).toBe('2027-02-28')
  })
  it('recognises a preset, and dates typed by hand', () => {
    expect(validityPreset('2026-12-24', '')).toBe(0)
    expect(validityPreset('2026-12-24', '2027-06-23')).toBe(6)
    expect(validityPreset('2026-12-24', '2027-06-30')).toBeNull()
  })
})

it('every standard condition has a type the database accepts and its words', () => {
  const words = en.limits.decide.templates as Record<string, string>
  for (const c of CONDITION_TEMPLATES) {
    expect(CONDITION_TYPES).toContain(c.type)
    expect(words[c.key], c.key).toBeTruthy()
  }
})

describe('shareChanges', () => {
  it('offers a tenth and a quarter either way of the limit in force', () => {
    expect(shareChanges(200_000).map((c) => c.amount)).toEqual([150_000, 180_000, 220_000, 250_000])
    expect(shareChanges(null)).toEqual([])
    expect(shareChanges(0)).toEqual([])
  })
})
