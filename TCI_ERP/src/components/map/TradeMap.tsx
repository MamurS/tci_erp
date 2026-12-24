/**
 * The book on the map: a dotted world, a point on every country our
 * policyholders sell to (its size is the exposure, its colour the worst
 * grade there) and a line for every trade route. Drawn on the hero band's
 * ink; the dots run on past the box, fading under the words beside it. The
 * labels (`children`) are the accessible part; the drawing is decoration.
 */

import { useId, useMemo } from 'react'
import type { ReactNode } from 'react'

import { gradeColor } from '../ui/gradeTone'
import { arc, routes, viewFor } from './flows'
import type { CountryExposure, TradeLimit, View } from './flows'
import { COUNTRY_XY, dots } from './worldDots'

interface TradeMapProps {
  limits: readonly TradeLimit[]
  countries: readonly CountryExposure[]
  /** The country pointed at in the list: the rest steps back. */
  active: string | null
  onActive: (country: string | null) => void
  /** Labels, placed by `labelStyle` in the same view. */
  children?: (view: View) => ReactNode
}

const RATIO = 2

export function TradeMap({ limits, countries, active, onActive, children }: TradeMapProps) {
  const land = useMemo(
    () =>
      dots()
        .map((d) => `M${d.x} ${d.y.toFixed(1)}h0`)
        .join(''),
    [],
  )
  const lines = useMemo(() => routes(limits), [limits])
  const origins = [...new Set(lines.map((l) => l.from))]
  const placed = countries.filter((c) => COUNTRY_XY[c.country])
  const view = viewFor([...placed.map((c) => c.country), ...origins], RATIO)
  // Marks keep their size on screen whatever part of the world is shown.
  const u = view.w / 1000
  const top = Math.max(1, ...placed.map((c) => c.amount))
  const faded = (hit: boolean) => (active && !hit ? 0.15 : 1)
  // The scale's solids are made for white; on ink they need light in them.
  const colour = (grade: string | null) => `color-mix(in oklab, ${gradeColor(grade ?? '')} 62%, white)`
  const fade = useId()
  return (
    <div className="relative aspect-[2/1] w-full" data-trade-map>
      <svg
        viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
        className="absolute inset-0 size-full overflow-visible"
        aria-hidden="true"
      >
        <linearGradient
          id={fade}
          gradientUnits="userSpaceOnUse"
          x1={view.x - view.w * 0.45}
          x2={view.x + view.w * 0.2}
          y1="0"
          y2="0"
        >
          <stop offset="0" stopColor="white" stopOpacity="0" />
          <stop offset="1" stopColor="white" stopOpacity="0.3" />
        </linearGradient>
        <path
          d={land}
          stroke={`url(#${fade})`}
          strokeWidth="2.6"
          strokeLinecap="round"
          fill="none"
        />
        {lines.map((l) => {
          const width = (2.2 + 4.5 * Math.sqrt(l.amount / top)) * u
          const d = arc(l.from, l.to)
          return (
            <g
              key={`${l.from}-${l.to}`}
              fill="none"
              stroke={colour(l.worst)}
              opacity={faded(active === l.to)}
              className="transition-opacity"
            >
              <path d={d} strokeWidth={width * 3} strokeOpacity="0.14" strokeLinecap="round" />
              <path d={d} strokeWidth={width} strokeOpacity="0.8" strokeLinecap="round" />
              <path
                d={d}
                stroke="white"
                strokeWidth={width}
                strokeLinecap="round"
                pathLength="100"
                strokeDasharray="3 97"
                className="trade-flow"
              />
            </g>
          )
        })}
        {origins.map((c) => (
          <circle key={c} cx={COUNTRY_XY[c][0]} cy={COUNTRY_XY[c][1]} r={5 * u} fill="white" />
        ))}
        {placed.map((c) => {
          const [x, y] = COUNTRY_XY[c.country]
          const r = (6 + 12 * Math.sqrt(c.amount / top)) * u
          return (
            <g
              key={c.country}
              fill={colour(c.worst)}
              opacity={faded(active === c.country)}
              className="pointer-events-auto transition-opacity"
              onMouseEnter={() => onActive(c.country)}
              onMouseLeave={() => onActive(null)}
            >
              <circle cx={x} cy={y} r={r * 1.9} opacity="0.18" />
              <circle cx={x} cy={y} r={r} opacity="0.92" />
            </g>
          )
        })}
      </svg>
      {children?.(view)}
    </div>
  )
}
