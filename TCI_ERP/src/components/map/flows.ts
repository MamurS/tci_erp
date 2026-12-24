/** The arithmetic of the trade map: which countries, how much, how graded,
 * and what part of the world to show. Pure, tested. */

import { COUNTRY_XY } from './worldDots'

export interface TradeLimit {
  /** The policyholder's country and the buyer's (ISO alpha-2). */
  from: string | null
  to: string | null
  /** In UZS; null when there is no rate — counted, never treated as zero. */
  amount: number | null
  grade: string | null
}

export interface CountryExposure {
  country: string
  amount: number
  limits: number
  missingRates: number
  /** The worst grade among the buyers there; null when none is rated. */
  worst: string | null
}

export interface Route {
  from: string
  to: string
  amount: number
  worst: string | null
}

/** A1 < A2 < … < D: the larger in byte order is the worse (0074). */
function worse(a: string | null, b: string | null): string | null {
  if (a === null || b === null) return a ?? b
  return a >= b ? a : b
}

/** Buyers' countries, the largest exposure first. */
export function byCountry(limits: readonly TradeLimit[]): CountryExposure[] {
  const map = new Map<string, CountryExposure>()
  for (const l of limits) {
    if (!l.to) continue
    const c = map.get(l.to) ?? { country: l.to, amount: 0, limits: 0, missingRates: 0, worst: null }
    c.limits += 1
    if (l.amount === null) c.missingRates += 1
    else c.amount += l.amount
    c.worst = worse(c.worst, l.grade)
    map.set(l.to, c)
  }
  return [...map.values()].sort((a, b) => b.amount - a.amount || a.country.localeCompare(b.country))
}

/** One line per pair of countries; trade inside a country has no line. */
export function routes(limits: readonly TradeLimit[]): Route[] {
  const map = new Map<string, Route>()
  for (const l of limits) {
    if (!l.from || !l.to || l.from === l.to || !COUNTRY_XY[l.from] || !COUNTRY_XY[l.to]) continue
    const key = `${l.from}>${l.to}`
    const r = map.get(key) ?? { from: l.from, to: l.to, amount: 0, worst: null }
    r.amount += l.amount ?? 0
    r.worst = worse(r.worst, l.grade)
    map.set(key, r)
  }
  return [...map.values()].sort((a, b) => a.amount - b.amount)
}

export interface View {
  x: number
  y: number
  w: number
  h: number
}

/** The part of the map that holds every named country with air around it, in
 * the box's proportions; never closer than a continent. */
export function viewFor(countries: readonly string[], ratio: number): View {
  const at = countries.map((c) => COUNTRY_XY[c]).filter((p) => p !== undefined)
  if (!at.length) return { x: 0, y: 0, w: 1000, h: 1000 / ratio }
  const xs = at.map((p) => p[0])
  const ys = at.map((p) => p[1])
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const w = Math.min(1000, Math.max((x1 - x0) * 1.5, (y1 - y0) * 1.6 * ratio, 220))
  const h = w / ratio
  return { x: (x0 + x1) / 2 - w / 2, y: (y0 + y1) / 2 - h / 2, w, h }
}

export interface PlacedLabel {
  country: string
  /** In per cent of the box. */
  left: number
  top: number
  /** Where the words stand from the point. */
  side: 'left' | 'right' | 'above' | 'below'
}

/** Labels for the largest countries that have room: never past the box, never
 * on one another. `width` / `height` are a label's size in per cent of it. */
export function placeLabels(
  countries: readonly string[],
  view: View,
  width: number,
  height: number,
  most: number,
): PlacedLabel[] {
  const out: PlacedLabel[] = []
  const boxes: { l: number; r: number; t: number; b: number }[] = []
  for (const country of countries) {
    if (out.length >= most) break
    const p = COUNTRY_XY[country]
    if (!p) continue
    const left = ((p[0] - view.x) / view.w) * 100
    const top = ((p[1] - view.y) / view.h) * 100
    for (const side of ['right', 'left', 'above', 'below'] as const) {
      const l = side === 'right' ? left : side === 'left' ? left - width : left - width / 2
      const t = side === 'above' ? top - height * 1.25 : side === 'below' ? top + height * 0.25 : top - height / 2
      const box = { l, r: l + width, t, b: t + height }
      if (box.l < 0 || box.r > 100 || box.t < 0 || box.b > 100) continue
      if (boxes.some((o) => box.l < o.r && box.r > o.l && box.t < o.b && box.b > o.t)) continue
      boxes.push(box)
      out.push({ country, left, top, side })
      break
    }
  }
  return out
}

/** A line lifted off the map, higher for a longer way. */
export function arc(from: string, to: string): string {
  const [ax, ay] = COUNTRY_XY[from]
  const [bx, by] = COUNTRY_XY[to]
  const d = Math.hypot(bx - ax, by - ay)
  return `M ${ax} ${ay} Q ${((ax + bx) / 2).toFixed(1)} ${(Math.min(ay, by) - d * 0.28).toFixed(1)} ${bx} ${by}`
}
