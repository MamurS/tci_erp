import { describe, expect, it } from 'vitest'

import MIGRATION from '../../../supabase/migrations/0120_tariff.sql?raw'
import M155 from '../../../supabase/migrations/0155_rating_scale_of_ten.sql?raw'
import {
  BUYER_STATES, DEFAULT_GRADES, MAX_LOADINGS_PCT, MISSING_TERMS, OCCASIONS, PARTS, TARIFF_READERS, VERDICTS,
  assumptionsValid, rateParts, rateScale,
} from './model'
import type { TariffAssumptions } from './model'

/** The starting values, read from the migration itself. */
const DEFAULTS = JSON.parse(/tariff_assumptions set default\s+'(\{[\s\S]+?\})'::jsonb/.exec(M155)![1]!) as TariffAssumptions

describe('the tariff', () => {
  it('names what the database names', () => {
    for (const p of PARTS) expect(MIGRATION).toContain(`'${p}', round(`)
    for (const s of BUYER_STATES) expect(MIGRATION).toContain(`'${s}'`)
    for (const m of MISSING_TERMS) expect(MIGRATION).toContain(`then '${m}' end`)
    expect(MIGRATION).toContain(`occasion in (${OCCASIONS.map((o) => `'${o}'`).join(', ')})`)
    expect(MIGRATION).toContain(`verdict in (${VERDICTS.map((v) => `'${v}'`).join(', ')})`)
    expect(MIGRATION).toContain(`tci.require_role(${TARIFF_READERS.map((r) => `'${r}'`).join(', ')});`)
    expect(Object.keys(DEFAULTS.default_pct).sort()).toEqual([...DEFAULT_GRADES].sort())
  })

  it('accepts the starting assumptions and refuses what the database refuses', () => {
    expect(MIGRATION).toContain(`<= ${MAX_LOADINGS_PCT}`)
    expect(assumptionsValid(DEFAULTS)).toBe(true)
    expect(assumptionsValid({ ...DEFAULTS, profit_pct: 51 })).toBe(false)
    expect(assumptionsValid({ ...DEFAULTS, usage_pct: 0 })).toBe(false)
    expect(assumptionsValid({ ...DEFAULTS, usage_pct: Number.NaN })).toBe(false)
    expect(assumptionsValid({ ...DEFAULTS, default_pct: { ...DEFAULTS.default_pct, C1: 0.5 } })).toBe(false)
  })

  it('places the rates on one line that always holds them', () => {
    const at = rateScale({ offered_rate: 0.2, technical_rate: 0.3, break_even_rate: 0.24 })!
    expect(at.even).toBeLessThan(at.technical)
    expect(at.offered!).toBeLessThan(at.even)
    expect(rateScale({ offered_rate: 9, technical_rate: 0.3, break_even_rate: 0.24 })!.offered).toBe(1)
    // the least rate may stand below break-even
    expect(rateScale({ offered_rate: null, technical_rate: 0.05, break_even_rate: 0.06 })).toMatchObject({ offered: null })
    expect(rateScale({ offered_rate: 0.2, technical_rate: null, break_even_rate: null })).toBeNull()
  })

  it('shows the parts that are something, adding up to the whole', () => {
    const parts = rateParts({ loss: 0.24, safety: 0, reinsurance: 0, expenses: 0.144, acquisition: 0.048, profit: 0.048, floor: 0 })
    expect(parts.map((p) => p.part)).toEqual(['loss', 'expenses', 'acquisition', 'profit'])
    expect(parts.reduce((s, p) => s + p.share, 0)).toBeCloseTo(1)
    expect(rateParts(null)).toEqual([])
  })
})
