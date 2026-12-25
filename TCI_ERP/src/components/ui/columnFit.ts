/**
 * Which columns give way when a table is narrower than it needs (Table,
 * `yields`). A name is what a row is found by, so it is the LAST thing to
 * shrink: secondary columns leave first, in the order the screen declares.
 * Pure arithmetic in rem; the component measures the box.
 */

/** A name column never gets narrower than this: about 25 characters. */
export const FILL_MIN = '13rem'

/** `'7.75rem'` or a sum `'calc(3rem + 2rem)'` → rem. */
export function widthRem(width: string): number {
  return [...width.matchAll(/([\d.]+)rem/g)].reduce((sum, m) => sum + Number(m[1]), 0)
}

/** Two sides of a cell's padding, in rem: ordinary rows and `dense` ones. */
export const CELL_PAD = { normal: 2, dense: 1.5 } as const

/** What the box offers, in rem at 100 % text: a column's TEXT grows with the
 * person's text size, its padding does not, so each column drawn needs a
 * little less than its width times the size. */
export function boxAtFullText(boxRem: number, text: number, drawn: number, pad: number): number {
  return boxRem <= 0 ? 0 : (boxRem + drawn * pad * (text - 1)) / text
}

/** What the table needs with these columns out, in rem at 100 % text. */
export function neededRem(columns: readonly string[], fillMin: string, out: readonly number[]): number {
  return columns.reduce((sum, c, i) => (out.includes(i) ? sum : sum + widthRem(c === 'fill' ? fillMin : c)), 0)
}

/** The columns that give way in a box this wide, beyond those the person hid. */
export function yieldColumns(
  columns: readonly string[],
  boxRem: number,
  fillMin: string,
  order: readonly number[],
  hidden: readonly number[] = [],
): number[] {
  const out: number[] = []
  if (boxRem <= 0) return out
  for (const index of order) {
    if (neededRem(columns, fillMin, [...hidden, ...out]) <= boxRem) break
    if (index < columns.length && !hidden.includes(index)) out.push(index)
  }
  return out
}
