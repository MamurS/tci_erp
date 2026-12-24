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
          <path d={segment(455, i * step + GAP / 2, (i + 1) * step - GAP / 2)} strokeWidth="34" />
          <path
            d={segment(395, i * step + GAP / 2, (i + 1) * step - GAP / 2)}
            strokeWidth="60"
            opacity="0.16"
          />
        </g>
      ))}
      {Array.from({ length: 71 }, (_, i) => (
        <path
          key={i}
          d={`M ${point(345, (i * 180) / 70)} L ${point(i % 10 === 0 ? 318 : 332, (i * 180) / 70)}`}
          stroke="white"
          strokeWidth="2"
          opacity={i % 10 === 0 ? 0.55 : 0.22}
        />
      ))}
      <path
        d={`M ${point(60, 52)} L ${point(425, 52)}`}
        stroke="white"
        strokeWidth="6"
        strokeLinecap="round"
      />
      <circle cx="500" cy="500" r="52" fill="white" opacity="0.12" />
      <circle cx="500" cy="500" r="20" fill="white" />
    </svg>
  )
}
