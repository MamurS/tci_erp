/**
 * A statement copied from a spreadsheet laid onto the lines of our form. The
 * rows are found by the form's line codes, else by their captions, else taken
 * in order from the line the person stood on. Which column is this period's
 * is the person's to confirm: it is only suggested. Pure.
 */

import { normalize } from '../../../components/ui/combobox'
import { pastedCells, pastedFigure } from '../../../lib/pastedTable'

export interface PasteLine {
  key: string
  code?: string
  captions: readonly string[]
  /** Typed positive and subtracted: brackets on the form are not a minus. */
  deduction?: boolean
}

export type PasteMode = 'code' | 'caption' | 'order'

export interface PasteColumn {
  index: number
  /** Its title in the pasted head, when there was one. */
  title: string | null
  count: number
}

export interface PastedStatement {
  mode: PasteMode
  columns: PasteColumn[]
  /** The columns suggested for this period; a second one when income and
   * expense stand in two columns of one form. */
  suggested: number[]
  /** Rows laid on a line, and pasted rows with a figure that found none. */
  rows: { key: string; figures: Map<number, number> }[]
  unmatched: string[]
}

const codeKey = (v: string) => v.replace(/[.\s]+$/g, '').replace(/^0+(?=\w)/, '').toLowerCase()
const captionKey = (v: string) => normalize(v).replace(/\([^)]*\)/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

export function pasteStatement(
  text: string,
  lines: readonly PasteLine[],
  options: { from?: string | null; year?: number } = {},
): PastedStatement | null {
  const cells = pastedCells(text)
  if (!cells.length) return null
  const width = Math.max(...cells.map((r) => r.length))
  const all = Array.from({ length: width }, (_, i) => i)
  const byCode = new Map(lines.filter((l) => l.code).map((l) => [codeKey(l.code!), l]))
  const byCaption = new Map(lines.flatMap((l) => l.captions.filter(Boolean).map((c) => [captionKey(c), l] as const)))

  const hits = (find: (cell: string) => PasteLine | undefined) =>
    all
      .map((i) => ({ i, n: new Set(cells.map((r) => find(r[i] ?? '')?.key).filter(Boolean)).size }))
      .sort((a, b) => b.n - a.n || a.i - b.i)[0]!
  const findCode = (cell: string) => (cell ? byCode.get(codeKey(cell)) : undefined)
  const findCaption = (cell: string) => (cell ? byCaption.get(captionKey(cell)) : undefined)
  const code = hits(findCode)
  const caption = hits(findCaption)
  const enough = Math.max(2, Math.ceil(cells.length * 0.3))
  const mode: PasteMode = width > 1 && code.n >= enough && code.n >= caption.n ? 'code' : width > 1 && caption.n >= Math.min(2, cells.length) ? 'caption' : 'order'
  const keyColumn = mode === 'code' ? code.i : mode === 'caption' ? caption.i : -1

  const valueColumns = all.filter((i) => i > keyColumn && cells.some((r) => pastedFigure(r[i] ?? '') !== null) && !(mode !== 'code' && hits(findCode).n >= enough && i === code.i))
  if (!valueColumns.length) return null

  const rows: PastedStatement['rows'] = []
  const unmatched: string[] = []
  const seen = new Set<string>()
  let at = options.from ? Math.max(0, lines.findIndex((l) => l.key === options.from)) : 0
  for (const r of mode === 'order' ? pastedCells(text, true) : cells) {
    const figures = new Map<number, number>()
    for (const i of valueColumns) {
      const n = pastedFigure(r[i] ?? '')
      if (n !== null) figures.set(i, n)
    }
    let line: PasteLine | undefined
    if (mode === 'order') {
      if (!figures.size && r.some((c) => /\p{L}/u.test(c))) continue // a head row
      line = lines[at++]
    } else line = (mode === 'code' ? findCode : findCaption)(r[keyColumn] ?? '')
    if (!line || seen.has(line.key)) {
      if (figures.size && r.some((c) => /\p{L}{2}/u.test(c))) unmatched.push(r.find((c) => /\p{L}{2}/u.test(c))!)
      continue
    }
    seen.add(line.key)
    if (line.deduction) for (const [i, n] of figures) figures.set(i, Math.abs(n))
    rows.push({ key: line.key, figures })
  }

  const head = cells.find((r) => valueColumns.some((i) => /\p{L}|20\d\d/u.test(r[i] ?? '')))
  const columns = valueColumns
    .map((index) => {
      const title = head?.[index] ?? ''
      return { index, title: /\p{L}|20\d\d/u.test(title) ? title : null, count: rows.filter((r) => r.figures.has(index)).length }
    })
    .filter((c) => c.count > 0)
  if (!columns.length) return null

  const ofYear = options.year ? columns.filter((c) => c.title?.includes(String(options.year))) : []
  const chosen = ofYear[ofYear.length - 1] ?? columns[columns.length - 1]!
  const suggested = [chosen.index]
  // Income and expense in two columns: no row fills both.
  const beside = columns[columns.indexOf(chosen) - 1]
  if (columns.length >= 4 && beside && !rows.some((r) => r.figures.has(chosen.index) && r.figures.has(beside.index)))
    suggested.unshift(beside.index)
  return { mode, columns, suggested, rows, unmatched }
}

/** line key → figure, from the first chosen column that has one. */
export function pastedValues(pasted: PastedStatement, columns: readonly number[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const row of pasted.rows) {
    const from = columns.find((c) => row.figures.has(c))
    if (from !== undefined) out[row.key] = row.figures.get(from)!
  }
  return out
}
