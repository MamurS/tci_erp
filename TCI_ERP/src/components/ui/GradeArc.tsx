/**
 * The product's own picture: the grade scale A1 → D as a half dial, the
 * subject of every decision in the app. Drawn from the grade tokens; pure
 * decoration, so hidden from assistive technology.
 */

const GRADES = ['a1', 'a2', 'b1', 'b2', 'c1', 'c2', 'd'] as const
const GAP = 1.6

function point(r: number, deg: number): string {
  const a = (Math.PI * deg) / 180
  return `${(500 - r * Math.cos(a)).toFixed(2)} ${(500 - r * Math.sin(a)).toFixed(2)}`
}

function segment(r: number, from: number, to: number): string {
  return `M ${point(r, from)} A ${r} ${r} 0 0 1 ${point(r, to)}`
}

export function GradeArc({ className = '' }: { className?: string }) {
  const step = 180 / GRADES.length
  return (
    <svg viewBox="0 0 1000 500" className={className} aria-hidden="true">
      {GRADES.map((g, i) => (
        <g key={g} fill="none" stroke={`var(--color-grade-${g})`}>
          <path d={segment(455, i * step + GAP / 2, (i + 1) * step - GAP / 2)} strokeWidth="46" opacity="0.55" />
        </g>
      ))}
    </svg>
  )
}
