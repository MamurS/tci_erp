/**
 * The picture of the sign-in page: the world the insured trade crosses, a line
 * for every sale on credit and, where the buyer is, a point in the colour of a
 * grade. An illustration — no figure of the book reaches this page.
 */

import { useId, useMemo } from 'react'

import { gradeColor } from '../ui/gradeTone'
import { arc } from './flows'
import { COUNTRY_XY, dots } from './worldDots'

/** Seller, buyer, the buyer's grade. */
const SALES: readonly [string, string, string][] = [
  ['UZ', 'DE', 'A2'],
  ['UZ', 'TR', 'C1'],
  ['UZ', 'CN', 'A3'],
  ['UZ', 'AE', 'B1'],
  ['UZ', 'KR', 'A1'],
  ['UZ', 'IN', 'B2'],
  ['UZ', 'GB', 'A2'],
  ['UZ', 'ZA', 'C1'],
  ['UZ', 'US', 'A3'],
  ['UZ', 'ID', 'B2'],
  ['DE', 'BR', 'B2'],
]

export function WorldTrade({ className }: { className?: string }) {
  const land = useMemo(() => dots().map((d) => `M${d.x} ${d.y.toFixed(1)}h0`).join(''), [])
  const id = useId()
  return (
    <svg viewBox="150 0 760 400" className={className} aria-hidden="true" data-login-art>
      <defs>
        {/* The land fades towards the words above and the panel's edges. */}
        <radialGradient id={id} gradientUnits="userSpaceOnUse" cx="600" cy="150" r="470">
          <stop offset="0" stopColor="var(--color-accent-400)" stopOpacity="0.55" />
          <stop offset="1" stopColor="var(--color-accent-400)" stopOpacity="0.12" />
        </radialGradient>
      </defs>
      <path d={land} stroke={`url(#${id})`} strokeWidth="3" strokeLinecap="round" fill="none" />
      {SALES.map(([from, to, grade], i) => (
        <g key={`${from}-${to}`} fill="none" strokeLinecap="round">
          <path d={arc(from, to)} stroke={gradeColor(grade)} strokeWidth="1.8" strokeOpacity="0.65" />
          <path
            d={arc(from, to)}
            stroke="var(--color-white)"
            strokeWidth="2.4"
            pathLength="100"
            strokeDasharray="3 97"
            className="trade-flow"
            style={{ animationDelay: `${-i * 0.7}s` }}
          />
        </g>
      ))}
      {SALES.map(([, to, grade]) => {
        const [x, y] = COUNTRY_XY[to]
        return (
          <g key={to} fill={gradeColor(grade)}>
            <circle cx={x} cy={y} r="11" opacity="0.18" />
            <circle cx={x} cy={y} r="5" />
          </g>
        )
      })}
      {[...new Set(SALES.map(([from]) => from))].map((c) => (
        <circle key={c} cx={COUNTRY_XY[c][0]} cy={COUNTRY_XY[c][1]} r={c === 'UZ' ? 7 : 5} fill="var(--color-accent-600)" stroke="var(--color-white)" strokeWidth="2" />
      ))}
    </svg>
  )
}
