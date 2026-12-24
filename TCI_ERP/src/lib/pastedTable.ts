/** A block copied from a spreadsheet, read as cells and figures. Pure. */

/** Rows of cells: tabs as Excel copies them, else semicolons. Empty rows are
 * dropped unless `keepEmpty` — a column laid in order keeps its blanks. */
export function pastedCells(text: string, keepEmpty = false): string[][] {
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n')
  const separator = lines.some((l) => l.includes('\t')) ? '\t' : lines.some((l) => l.includes(';')) ? ';' : null
  return lines
    .map((l) => (separator ? l.split(separator) : [l]).map((c) => c.replace(/^"(.*)"$/, '$1').trim()))
    .filter((cells) => keepEmpty || cells.some((c) => c !== ''))
}

/** The number a cell shows, whatever the locale it was printed in:
 * «1 234,56», «1,234.56», «(1 234)», «1.234.567». null — not a figure. A lone
 * separator before exactly three digits groups thousands: statements and
 * limits are not written to three decimals. */
export function pastedFigure(cell: string): number | null {
  let text = cell.replace(/[\s\u00a0\u202f']/g, '').replace(/[−–—]/g, '-')
  const bracketed = /^\(.*\)$/.test(text)
  if (bracketed) text = text.slice(1, -1)
  const negative = bracketed || /^-|-$/.test(text)
  text = text.replace(/^[-+]|-$/g, '')
  if (!/^\d[\d.,]*$/.test(text)) return null
  const last = Math.max(text.lastIndexOf('.'), text.lastIndexOf(','))
  if (last >= 0) {
    const mark = text[last]!
    const both = text.includes('.') && text.includes(',')
    const repeated = text.indexOf(mark) !== last
    const decimal = both ? !repeated : !repeated && text.length - last - 1 !== 3
    text = decimal ? `${text.slice(0, last).replace(/[.,]/g, '')}.${text.slice(last + 1)}` : text.replace(/[.,]/g, '')
  }
  const n = Number(text)
  return Number.isFinite(n) ? (negative ? -n : n) : null
}
