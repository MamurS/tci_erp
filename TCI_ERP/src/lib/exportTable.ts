/** Excel export of a rendered analysis table (SheetJS). */
import * as XLSX from 'xlsx'

import { reportAccess } from './access'

export function exportTableToExcel(container: HTMLElement | null, fileName: string): void {
  const table = container?.querySelector('table')
  if (!table) return
  const workbook = XLSX.utils.table_to_book(table)
  XLSX.writeFile(workbook, fileName)
  reportAccess('export', fileName)
}

export function exportFileName(buyer: string, tab: string): string {
  const date = new Date().toISOString().slice(0, 10)
  const safe = (s: string) => s.replace(/[^\p{L}\p{N}_-]+/gu, '_')
  return `${safe(buyer)}_${safe(tab)}_${date}.xlsx`
}

/** Rows as they are — numbers stay numbers — under their headings. */
export function exportRowsToExcel(
  headings: readonly string[],
  rows: readonly (readonly (string | number | null)[])[],
  fileName: string,
): void {
  const sheet = XLSX.utils.aoa_to_sheet([[...headings], ...rows.map((r) => [...r])])
  sheet['!cols'] = headings.map((h, i) => ({
    wch: Math.min(48, Math.max(h.length, ...rows.map((r) => String(r[i] ?? '').length)) + 2),
  }))
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, sheet, 'TCI')
  XLSX.writeFile(workbook, fileName)
  reportAccess('export', fileName)
}
