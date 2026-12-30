import { describe, expect, it } from 'vitest'

import MODELS from '../../../../credit_engine/src/credit_engine/models.py?raw'
import RISK_CONTEXT from '../../../../credit_engine/src/credit_engine/risk_context.py?raw'
import type { RatingResponse, RiskAdjustmentLine, RiskContext } from '../../lib/analytics'
import { countryInactive, riskTrace, signedNotch } from './integrationTrace'

const fullTable: RiskContext['adjustments'] = {
  sector: { A: { notch: 1, cap_grade: null }, B: { notch: 0, cap_grade: null }, D: { notch: -2, cap_grade: null } },
  country: { '6': { notch: 0, cap_grade: '6' }, '2': { notch: 0, cap_grade: null }, unclassified: { notch: 0, cap_grade: null } },
}

function rating(lines: RiskAdjustmentLine[], patch: Partial<RatingResponse> = {}): Pick<
  RatingResponse,
  'grade' | 'base_grade' | 'risk_adjustments' | 'risk_context'
> {
  return {
    grade: '6',
    base_grade: '4',
    risk_adjustments: lines,
    risk_context: {
      sector_grade: 'B',
      country_category: 2,
      country_classified: true,
      country_source: 'oecd',
      adjustments: fullTable,
    },
    ...patch,
  }
}

const sectorLine = (grade: 'A' | 'B' | 'C' | 'D', notch: number, from: string, to: string): RiskAdjustmentLine => ({
  code: 'sector_adjustment',
  sector_grade: grade,
  notch,
  cap_grade: null,
  from_grade: from,
  to_grade: to,
})

const countryLine = (
  category: number | null,
  notch: number,
  from: string,
  to: string,
  extra: Partial<Extract<RiskAdjustmentLine, { code: 'country_adjustment' }>> = {},
): RiskAdjustmentLine => ({
  code: 'country_adjustment',
  country_category: category,
  country_key: category === null ? 'unclassified' : String(category),
  country_classified: category !== null,
  country_source: category === null ? null : 'oecd',
  notch,
  cap_grade: null,
  from_grade: from,
  to_grade: to,
  ...extra,
})

describe('the engine’s trace codes (credit_engine 0.2.0)', () => {
  it('are the three line codes of models.py', () => {
    expect(MODELS).toContain('code: Literal["sector_adjustment"] = "sector_adjustment"')
    expect(MODELS).toContain('code: Literal["country_adjustment"] = "country_adjustment"')
    expect(MODELS).toContain('code: Literal["grade_cap"] = "grade_cap"')
    expect(MODELS).toContain('cap_sources: list[Literal["sector", "country"]]')
    // a positive notch is a BETTER grade
    expect(RISK_CONTEXT).toContain('position -= sector_rule.notch')
  })
})

describe('riskTrace', () => {
  it('is null without adjustment lines', () => {
    expect(riskTrace({ grade: '4', risk_adjustments: undefined })).toBeNull()
    expect(riskTrace({ grade: '4', risk_adjustments: [] })).toBeNull()
    expect(riskTrace({ grade: null, risk_adjustments: [sectorLine('B', 0, '4', '4')] })).toBeNull()
  })

  it('a zero notch reads «no change»', () => {
    const trace = riskTrace(
      rating([sectorLine('B', 0, '4', '4'), countryLine(2, 0, '4', '4')], { grade: '4', base_grade: '4' }),
    )!
    expect(trace.changed).toBe(false)
    expect(trace.lines).toEqual([
      { key: 'risk.trace.sectorNoChange', params: { grade: 'B' } },
      {
        key: 'risk.trace.countryNoChange',
        params: {},
        country: { key: 'risk.trace.country.oecd', params: { category: 2 } },
      },
    ])
    expect(trace.context.sector).toEqual({ key: 'risk.trace.context.sector', params: { grade: 'B' } })
  })

  it('a sector notch reads its signed count and the move', () => {
    const trace = riskTrace(rating([sectorLine('D', -2, '4', '6'), countryLine(2, 0, '6', '6')]))!
    expect(trace.base).toBe('4')
    expect(trace.final).toBe('6')
    expect(trace.changed).toBe(true)
    expect(trace.lines[0]).toEqual({
      key: 'risk.trace.sectorNotch',
      params: { grade: 'D', signed: '−2', count: 2, from: '4', to: '6' },
    })
  })

  it('a country cap that bit alone is said on the country line', () => {
    const trace = riskTrace(
      rating(
        [
          sectorLine('B', 0, '5', '5'),
          countryLine(6, 0, '5', '5', { cap_grade: '6' }),
          { code: 'grade_cap', cap_grade: '6', cap_sources: ['country'], from_grade: '5', to_grade: '6' },
        ],
        { base_grade: '5' },
      ),
    )!
    expect(trace.lines).toHaveLength(2)
    expect(trace.lines[1]).toEqual({
      key: 'risk.trace.countryCap',
      params: { cap: '6', from: '5', to: '6' },
      country: { key: 'risk.trace.country.oecd', params: { category: 6 } },
    })
  })

  it('a cap after a notch, or from both rules, gets a line of its own', () => {
    const trace = riskTrace(
      rating([
        sectorLine('A', 1, '4', '3'),
        countryLine(6, 0, '3', '3', { cap_grade: '6' }),
        { code: 'grade_cap', cap_grade: '6', cap_sources: ['sector', 'country'], from_grade: '3', to_grade: '6' },
      ]),
    )!
    expect(trace.lines.map((l) => l.key)).toEqual(['risk.trace.sectorNotch', 'risk.trace.countryNoChange', 'risk.trace.capBoth'])
    expect(trace.lines[0]!.params.signed).toBe('+1')
  })

  it('an internal category and «not classified» are named, never as 0', () => {
    const internal = riskTrace(
      rating([countryLine(4, -1, '4', '5', { country_source: 'internal' })], {
        grade: '5',
        risk_context: { ...rating([]).risk_context!, sector_grade: null, country_source: 'internal', country_category: 4 },
      }),
    )!
    expect(internal.lines[0]!.country).toEqual({ key: 'risk.trace.country.internal', params: { category: 4 } })
    expect(internal.context.sector.key).toBe('risk.trace.context.noSector')

    const unclassified = riskTrace(
      rating([countryLine(null, 0, '4', '4')], {
        grade: '4',
        risk_context: { ...rating([]).risk_context!, country_category: null, country_classified: false, country_source: null },
      }),
    )!
    expect(unclassified.lines[0]!.country).toEqual({ key: 'risk.trace.country.unclassified', params: {} })
  })

  it('a country part not yet in force says so', () => {
    const context: RiskContext = {
      sector_grade: 'B',
      country_category: null,
      country_classified: false,
      country_source: null,
      adjustments: { sector: fullTable.sector, country: {} },
    }
    expect(countryInactive(context)).toBe(true)
    expect(countryInactive(undefined)).toBe(false)
    const trace = riskTrace(
      rating([sectorLine('B', 0, '4', '4'), countryLine(null, 0, '4', '4')], {
        grade: '4',
        base_grade: '4',
        risk_context: context,
      }),
    )!
    expect(trace.lines[1]).toEqual({ key: 'risk.trace.countryInactive', params: {} })
    expect(trace.context.country.key).toBe('risk.trace.context.countryInactive')
  })

  it('signs a notch with a true minus', () => {
    expect(signedNotch(2)).toBe('+2')
    expect(signedNotch(-1)).toBe('−1')
    expect(signedNotch(0)).toBe('0')
  })
})
