/**
 * The document's own drawings, one per cover and reused inside: the grade
 * dial A1 → D (what every limit rests on), the dotted globe with trade routes
 * (what is insured), and the flow of deliveries fanning out to buyers. Plain
 * SVG computed from formulas — no pictures, no fonts, nothing to license.
 * Coordinates are rounded, so the markup (and its pinned hash) is the same on
 * every machine. Decoration only: hidden from assistive technology.
 */

import { C, GRADE_COLOURS } from './shared'

const f = (n: number) => String(Math.round(n * 10) / 10)

function polar(r: number, deg: number): string {
  const a = (Math.PI * deg) / 180
  return `${f(500 - r * Math.cos(a))} ${f(500 - r * Math.sin(a))}`
}

/** The grade scale as a half dial, `width` px wide. */
export function gradeDial(width: number, dark: boolean): string {
  const step = 180 / GRADE_COLOURS.length
  const arc = (r: number, i: number) => `M${polar(r, i * step + 0.9)}A${r} ${r} 0 0 1 ${polar(r, (i + 1) * step - 0.9)}`
  const line = dark ? C.white : C.ink
  const bands = GRADE_COLOURS.map(
    (c, i) =>
      `<path d="${arc(462, i)}" stroke="${c}" stroke-width="40"></path><path d="${arc(396, i)}" stroke="${c}" stroke-width="62" stroke-opacity="${dark ? 0.2 : 0.13}"></path>`,
  ).join('')
  const ticks = (major: boolean) =>
    Array.from({ length: 71 }, (_, i) => i)
      .filter((i) => (i % 10 === 0) === major)
      .map((i) => `M${polar(346, (i * 180) / 70)}L${polar(major ? 318 : 332, (i * 180) / 70)}`)
      .join('')
  return `<svg width="${width}" height="${Math.round(width * 0.554)}" viewBox="0 0 1000 554" fill="none" style="display: block;" aria-hidden="true">${bands}<path d="${ticks(false)}" stroke="${line}" stroke-opacity="0.22" stroke-width="2"></path><path d="${ticks(true)}" stroke="${line}" stroke-opacity="0.6" stroke-width="2.5"></path><path d="M${polar(64, 40)}L${polar(428, 40)}" stroke="${line}" stroke-width="7" stroke-linecap="round"></path><circle cx="500" cy="500" r="54" fill="${line}" fill-opacity="0.12"></circle><circle cx="500" cy="500" r="21" fill="${line}"></circle></svg>`
}

/** A point of the sphere (degrees) turned and projected onto the page. */
function project(lat: number, lon: number): { x: number; y: number; z: number } {
  const p = (lat * Math.PI) / 180
  const l = (lon * Math.PI) / 180
  const tilt = 0.42
  const x = Math.cos(p) * Math.sin(l)
  const y0 = Math.sin(p)
  const z0 = Math.cos(p) * Math.cos(l)
  return { x, y: y0 * Math.cos(tilt) - z0 * Math.sin(tilt), z: y0 * Math.sin(tilt) + z0 * Math.cos(tilt) }
}

/** Trade routes: one origin, seven destinations, all on the visible side. */
const HOME = [44, -4] as const
const PORTS = [
  [62, -58],
  [40, -52],
  [18, -38],
  [66, 28],
  [48, 48],
  [30, 34],
  [14, 14],
] as const

/** The globe: `width` px square, dots by depth, routes arching off it. */
export function globe(width: number, id: string): string {
  const R = 440
  const at = (q: { x: number; y: number }, k = 1) => `${f(500 + q.x * R * k)} ${f(500 - q.y * R * k)}`
  const layers: string[][] = [[], [], []]
  for (let lat = -87; lat <= 87; lat += 4.5) {
    const n = Math.max(1, Math.round(80 * Math.cos((lat * Math.PI) / 180)))
    for (let i = 0; i < n; i++) {
      const q = project(lat, (i * 360) / n + lat * 0.7)
      if (q.z > 0.03) layers[q.z > 0.72 ? 2 : q.z > 0.38 ? 1 : 0]!.push(`M${at(q)}h.1`)
    }
  }
  const dots = layers
    .map((d, i) => `<path d="${d.join('')}" stroke="${C.onDark}" stroke-opacity="${[0.22, 0.42, 0.66][i]}" stroke-width="${[3, 4, 5][i]}" stroke-linecap="round"></path>`)
    .join('')
  const home = project(HOME[0], HOME[1])
  const routes = PORTS.map(([lat, lon]) => {
    const to = project(lat, lon)
    const mid = { x: (home.x + to.x) / 2, y: (home.y + to.y) / 2 }
    const len = Math.max(0.2, Math.hypot(mid.x, mid.y))
    const lift = 1 + (0.34 * Math.hypot(home.x - to.x, home.y - to.y)) / len
    return `<path d="M${at(home)}Q${at(mid, lift)} ${at(to)}" stroke="url(#kp-${id}-route)" stroke-width="3.5" stroke-linecap="round"></path><circle cx="${f(500 + to.x * R)}" cy="${f(500 - to.y * R)}" r="16" fill="${C.white}" fill-opacity="0.16"></circle><circle cx="${f(500 + to.x * R)}" cy="${f(500 - to.y * R)}" r="6" fill="${C.white}"></circle>`
  }).join('')
  const [hx, hy] = [f(500 + home.x * R), f(500 - home.y * R)]
  return `<svg width="${width}" height="${width}" viewBox="0 0 1000 1000" fill="none" style="display: block;" aria-hidden="true"><defs><radialGradient id="kp-${id}-body" cx="0.62" cy="0.25" r="0.85"><stop offset="0" stop-color="${C.cobalt500}" stop-opacity="0.6"></stop><stop offset="0.6" stop-color="${C.cobalt900}" stop-opacity="0.55"></stop><stop offset="1" stop-color="${C.ink}" stop-opacity="0.2"></stop></radialGradient><linearGradient id="kp-${id}-route" gradientUnits="userSpaceOnUse" x1="120" y1="0" x2="880" y2="0"><stop offset="0" stop-color="#ff9ad2"></stop><stop offset="0.5" stop-color="${C.white}"></stop><stop offset="1" stop-color="#8fb0ff"></stop></linearGradient></defs><circle cx="500" cy="500" r="${R}" fill="url(#kp-${id}-body)" stroke="${C.cobalt400}" stroke-opacity="0.45" stroke-width="1.5"></circle>${dots}${routes}<circle cx="${hx}" cy="${hy}" r="30" fill="${C.white}" fill-opacity="0.18"></circle><circle cx="${hx}" cy="${hy}" r="12" fill="${C.white}"></circle></svg>`
}

/** Deliveries: one bundle on the left opening into many on the right. */
export function flows(width: number, height: number): string {
  const n = 27
  const paths = Array.from({ length: n }, (_, i) => {
    const k = i / (n - 1)
    const y0 = height * (0.6 + 0.12 * k)
    const y1 = height * (0.02 + 0.96 * k)
    const end = width * (0.62 + 0.3 * ((i * 7) % 11) / 10)
    const strong = i % 4 === 1
    return `<path d="M-10 ${f(y0)}C${f(width * 0.34)} ${f(y0)} ${f(width * 0.36)} ${f(y1)} ${f(end)} ${f(y1)}" stroke="${C.white}" stroke-opacity="${strong ? 0.95 : 0.34}" stroke-width="${strong ? 2.4 : 1.3}"></path><circle cx="${f(end)}" cy="${f(y1)}" r="${strong ? 5.5 : 3}" fill="${strong ? GRADE_DOTS[(i >> 2) % GRADE_DOTS.length] : C.white}" fill-opacity="${strong ? 1 : 0.6}"${strong ? ` stroke="${C.white}" stroke-width="2"` : ''}></circle>`
  }).join('')
  return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none" style="display: block;" aria-hidden="true">${paths}</svg>`
}

const GRADE_DOTS = [GRADE_COLOURS[0], GRADE_COLOURS[1], GRADE_COLOURS[4], GRADE_COLOURS[0], GRADE_COLOURS[6], GRADE_COLOURS[1], GRADE_COLOURS[2]]
