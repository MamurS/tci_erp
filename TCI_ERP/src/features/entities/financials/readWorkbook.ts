/** An .xlsx / .xls file as tab-separated text per sheet, the shape a paste
 * from Excel has. Loaded only when a file is opened: the parser is large. */

import * as XLSX from 'xlsx'

export function readWorkbook(bytes: ArrayBuffer): { name: string; text: string }[] {
  const book = XLSX.read(bytes, { cellDates: true })
  return book.SheetNames.map((name) => ({
    name,
    text: XLSX.utils
      .sheet_to_json<unknown[]>(book.Sheets[name]!, { header: 1, raw: true, defval: '', blankrows: false })
      .map((row) => row.map(cellText).join('\t'))
      .join('\n'),
  })).filter((s) => s.text.trim() !== '')
}

/** Figures plain with a point and at most two decimals (three would read as
 * grouped thousands); dates with their year; text on one line. */
function cellText(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  if (typeof value === 'number') return String(Math.round(value * 100) / 100)
  return String(value ?? '').replace(/\s+/g, ' ').trim()
}
