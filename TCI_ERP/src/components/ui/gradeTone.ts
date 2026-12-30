/** The badge classes of a grade: pastel by default — its tint, its deep ink
 * and its hairline from the grade scale (tokens `grade-a1-tint` /
 * `grade-a1-deep` / `grade-a1-line` …) — or, with white text on coloured
 * badges (0089, a person's choice), the ink as the fill behind white. Literal class
 * names, so Tailwind generates them. */
const GRADE_BADGE: Record<string, string> = {
  A1: 'bg-grade-a1-tint text-grade-a1-deep ring-grade-a1-line in-data-[badge-ink=white]:bg-grade-a1-ink in-data-[badge-ink=white]:text-white in-data-[badge-ink=white]:ring-grade-a1-ink',
  A2: 'bg-grade-a2-tint text-grade-a2-deep ring-grade-a2-line in-data-[badge-ink=white]:bg-grade-a2-ink in-data-[badge-ink=white]:text-white in-data-[badge-ink=white]:ring-grade-a2-ink',
  A3: 'bg-grade-a3-tint text-grade-a3-deep ring-grade-a3-line in-data-[badge-ink=white]:bg-grade-a3-ink in-data-[badge-ink=white]:text-white in-data-[badge-ink=white]:ring-grade-a3-ink',
  B1: 'bg-grade-b1-tint text-grade-b1-deep ring-grade-b1-line in-data-[badge-ink=white]:bg-grade-b1-ink in-data-[badge-ink=white]:text-white in-data-[badge-ink=white]:ring-grade-b1-ink',
  B2: 'bg-grade-b2-tint text-grade-b2-deep ring-grade-b2-line in-data-[badge-ink=white]:bg-grade-b2-ink in-data-[badge-ink=white]:text-white in-data-[badge-ink=white]:ring-grade-b2-ink',
  C1: 'bg-grade-c1-tint text-grade-c1-deep ring-grade-c1-line in-data-[badge-ink=white]:bg-grade-c1-ink in-data-[badge-ink=white]:text-white in-data-[badge-ink=white]:ring-grade-c1-ink',
  C2: 'bg-grade-c2-tint text-grade-c2-deep ring-grade-c2-line in-data-[badge-ink=white]:bg-grade-c2-ink in-data-[badge-ink=white]:text-white in-data-[badge-ink=white]:ring-grade-c2-ink',
  D1: 'bg-grade-d1-tint text-grade-d1-deep ring-grade-d1-line in-data-[badge-ink=white]:bg-grade-d1-ink in-data-[badge-ink=white]:text-white in-data-[badge-ink=white]:ring-grade-d1-ink',
  D2: 'bg-grade-d2-tint text-grade-d2-deep ring-grade-d2-line in-data-[badge-ink=white]:bg-grade-d2-ink in-data-[badge-ink=white]:text-white in-data-[badge-ink=white]:ring-grade-d2-ink',
  D3: 'bg-grade-d3-tint text-grade-d3-deep ring-grade-d3-line in-data-[badge-ink=white]:bg-grade-d3-ink in-data-[badge-ink=white]:text-white in-data-[badge-ink=white]:ring-grade-d3-ink',
}

/** The solid of a grade, for bars, dots and chart marks. */
const GRADE_SOLID: Record<string, string> = {
  A1: 'bg-grade-a1',
  A2: 'bg-grade-a2',
  A3: 'bg-grade-a3',
  B1: 'bg-grade-b1',
  B2: 'bg-grade-b2',
  C1: 'bg-grade-c1',
  C2: 'bg-grade-c2',
  D1: 'bg-grade-d1',
  D2: 'bg-grade-d2',
  D3: 'bg-grade-d3',
}

/** The soft fill of a grade, for a bar that carries its own text: dark ink
 * reads on it as well as on the grey track beside it. */
const GRADE_SOFT: Record<string, string> = {
  A1: 'bg-grade-a1-line',
  A2: 'bg-grade-a2-line',
  A3: 'bg-grade-a3-line',
  B1: 'bg-grade-b1-line',
  B2: 'bg-grade-b2-line',
  C1: 'bg-grade-c1-line',
  C2: 'bg-grade-c2-line',
  D1: 'bg-grade-d1-line',
  D2: 'bg-grade-d2-line',
  D3: 'bg-grade-d3-line',
}

/** The scale's grade a code belongs to: A1 … D3, or a sector's letter by the
 * middle of its place («A» … «D»); null for anything else. */
const LETTER: Record<string, string> = { A: 'A1', B: 'B1', C: 'C1', D: 'D2' }
export function gradeKey(grade: string): string | null {
  const g = grade.trim().toUpperCase()
  if (g in GRADE_BADGE) return g
  return LETTER[g] ?? null
}

export function gradeBadgeTone(grade: string): string {
  const key = gradeKey(grade)
  return key ? GRADE_BADGE[key] : 'bg-slate-100 text-slate-700'
}

/** The same solid as a CSS colour, for SVG marks. */
export function gradeColor(grade: string): string {
  const key = gradeKey(grade)
  return key ? `var(--color-grade-${key.toLowerCase()})` : 'var(--color-slate-400)'
}

export function gradeSolid(grade: string): string {
  const key = gradeKey(grade)
  return key ? GRADE_SOLID[key] : 'bg-slate-400'
}

export function gradeSoft(grade: string): string {
  const key = gradeKey(grade)
  return key ? GRADE_SOFT[key] : 'bg-slate-200'
}
