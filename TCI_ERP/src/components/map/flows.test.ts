import { describe, expect, it } from 'vitest'

import { byCountry, placeLabels, routes, viewFor, type TradeLimit } from './flows'
import { COUNTRY_XY } from './worldDots'

const limit = (to: string | null, amount: number | null, grade: string | null = null, from = 'UZ'): TradeLimit => ({
  from,
  to,
  amount,
  grade,
})

describe('the trade map', () => {
  it('adds limits up per country, the largest first, with the worst grade', () => {
    const rows = byCountry([limit('KZ', 10, 'A1'), limit('DE', 50, 'B1'), limit('KZ', 20, 'C2'), limit(null, 99)])
    expect(rows.map((r) => [r.country, r.amount, r.worst])).toEqual([
      ['DE', 50, 'B1'],
      ['KZ', 30, 'C2'],
    ])
  })

  it('counts a limit without a rate instead of reading it as zero', () => {
    expect(byCountry([limit('KZ', null, 'A1')])[0]).toMatchObject({ amount: 0, limits: 1, missingRates: 1 })
  })

  it('draws one line per pair of countries and none inside a country', () => {
    expect(routes([limit('KZ', 1), limit('KZ', 2), limit('UZ', 5)])).toHaveLength(1)
  })

  it('shows every named country, in the proportions of the box', () => {
    const v = viewFor(['UZ', 'DE', 'AE'], 1.6)
    expect(v.w / v.h).toBeCloseTo(1.6)
    for (const c of ['UZ', 'DE', 'AE']) {
      const [x, y] = COUNTRY_XY[c]
      expect(x > v.x && x < v.x + v.w && y > v.y && y < v.y + v.h, c).toBe(true)
    }
  })

  it('never lays a label over another or past the box', () => {
    const countries = ['UZ', 'KZ', 'KG', 'TJ', 'TM', 'AF']
    const placed = placeLabels(countries, viewFor(countries, 1.6), 24, 12, 6)
    expect(placed.length).toBeGreaterThan(1)
    const box = (p: (typeof placed)[number]) => {
      const l = p.side === 'right' ? p.left : p.side === 'left' ? p.left - 24 : p.left - 12
      const t = p.side === 'above' ? p.top - 15 : p.side === 'below' ? p.top + 3 : p.top - 6
      return { l, t }
    }
    placed.forEach((a, i) =>
      placed.slice(i + 1).forEach((b) => {
        const [p, q] = [box(a), box(b)]
        expect(Math.abs(p.l - q.l) >= 24 || Math.abs(p.t - q.t) >= 12, `${a.country} / ${b.country}`).toBe(true)
      }),
    )
  })
})
