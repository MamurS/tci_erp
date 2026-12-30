/** The badge classes of a grade: pastel by default — its tint, its deep ink
 * and its hairline from the grade scale (tokens `grade-1-tint` /
 * `grade-1-deep` / `grade-1-line` …) — or, with white text on coloured
 * badges (0089, a person's choice), the ink as the fill behind white. Literal class
 * names, so Tailwind generates them. */
const GRADE_BADGE: Record<string, string> = {
  1: 'bg-grade-1-tint text-grade-1-deep ring-grade-1-line in-data-[badge-ink=white]:bg-grade-1-ink in-data-[badge-ink=white]:text-white in-data-[badge-ink=white]:ring-grade-1-ink',
  2: 'bg-grade-2-tint text-grade-2-deep ring-grade-2-line in-data-[badge-ink=white]:bg-grade-2-ink in-data-[badge-ink=white]:text-white in-data-[badge-ink=white]:ring-grade-2-ink',
  3: 'bg-grade-3-tint text-grade-3-deep ring-grade-3-line in-data-[badge-ink=white]:bg-grade-3-ink in-data-[badge-ink=white]:text-white in-data-[badge-ink=white]:ring-grade-3-ink',
  4: 'bg-grade-4-tint text-grade-4-deep ring-grade-4-line in-data-[badge-ink=white]:bg-grade-4-ink in-data-[badge-ink=white]:text-white in-data-[badge-ink=white]:ring-grade-4-ink',
  5: 'bg-grade-5-tint text-grade-5-deep ring-grade-5-line in-data-[badge-ink=white]:bg-grade-5-ink in-data-[badge-ink=white]:text-white in-data-[badge-ink=white]:ring-grade-5-ink',
  6: 'bg-grade-6-tint text-grade-6-deep ring-grade-6-line in-data-[badge-ink=white]:bg-grade-6-ink in-data-[badge-ink=white]:text-white in-data-[badge-ink=white]:ring-grade-6-ink',
  7: 'bg-grade-7-tint text-grade-7-deep ring-grade-7-line in-data-[badge-ink=white]:bg-grade-7-ink in-data-[badge-ink=white]:text-white in-data-[badge-ink=white]:ring-grade-7-ink',
  8: 'bg-grade-8-tint text-grade-8-deep ring-grade-8-line in-data-[badge-ink=white]:bg-grade-8-ink in-data-[badge-ink=white]:text-white in-data-[badge-ink=white]:ring-grade-8-ink',
  9: 'bg-grade-9-tint text-grade-9-deep ring-grade-9-line in-data-[badge-ink=white]:bg-grade-9-ink in-data-[badge-ink=white]:text-white in-data-[badge-ink=white]:ring-grade-9-ink',
  10: 'bg-grade-10-tint text-grade-10-deep ring-grade-10-line in-data-[badge-ink=white]:bg-grade-10-ink in-data-[badge-ink=white]:text-white in-data-[badge-ink=white]:ring-grade-10-ink',
}

/** The solid of a grade, for bars, dots and chart marks. */
const GRADE_SOLID: Record<string, string> = {
  1: 'bg-grade-1',
  2: 'bg-grade-2',
  3: 'bg-grade-3',
  4: 'bg-grade-4',
  5: 'bg-grade-5',
  6: 'bg-grade-6',
  7: 'bg-grade-7',
  8: 'bg-grade-8',
  9: 'bg-grade-9',
  10: 'bg-grade-10',
}

/** The soft fill of a grade, for a bar that carries its own text: dark ink
 * reads on it as well as on the grey track beside it. */
const GRADE_SOFT: Record<string, string> = {
  1: 'bg-grade-1-line',
  2: 'bg-grade-2-line',
  3: 'bg-grade-3-line',
  4: 'bg-grade-4-line',
  5: 'bg-grade-5-line',
  6: 'bg-grade-6-line',
  7: 'bg-grade-7-line',
  8: 'bg-grade-8-line',
  9: 'bg-grade-9-line',
  10: 'bg-grade-10-line',
}

/** The scale's grade a code belongs to: 1 … 10, or a sector's letter by the
 * middle of its place («A» … «D»); null for anything else. */
const LETTER: Record<string, string> = { A: '1', B: '4', C: '6', D: '9' }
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
  return key ? `var(--color-grade-${key})` : 'var(--color-slate-400)'
}

export function gradeSolid(grade: string): string {
  const key = gradeKey(grade)
  return key ? GRADE_SOLID[key] : 'bg-slate-400'
}

export function gradeSoft(grade: string): string {
  const key = gradeKey(grade)
  return key ? GRADE_SOFT[key] : 'bg-slate-200'
}
