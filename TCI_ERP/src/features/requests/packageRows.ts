/** The buyer package while it is typed, pasted or changed. Pure. */

import { parseAmount } from '../../components/ui/amount'
import { pastedCells, pastedFigure } from '../../lib/pastedTable'
import type { RequestBuyerInput } from './types'

export interface PackageRow {
  /** Local key: a new row has no id yet. */
  key: string
  /** Its row in the database, once saved. */
  id?: string
  /** Saved with a company: which one it is is not changed here. */
  identified?: boolean
  entity_id: string | null
  proposed_name: string
  /** Plain values as typed ("" while empty). */
  amount: string
  days: string
}

export type RowProblem = 'name' | 'amount' | 'twice'

let next = 0
export function emptyRow(from: Partial<PackageRow> = {}): PackageRow {
  return { key: `r${next++}`, entity_id: null, proposed_name: '', amount: '', days: '', ...from }
}

export function rowProblem(row: PackageRow, rows: readonly PackageRow[]): RowProblem | null {
  if (!row.entity_id && !row.proposed_name.trim()) return 'name'
  if (row.entity_id && rows.some((r) => r.key !== row.key && r.entity_id === row.entity_id)) return 'twice'
  return (parseAmount(row.amount) ?? 0) > 0 ? null : 'amount'
}

export function isBlank(row: PackageRow): boolean {
  return !row.id && !row.entity_id && !row.proposed_name.trim() && !row.amount
}

export function packageTotal(rows: readonly PackageRow[]): number {
  return rows.reduce((sum, r) => sum + (parseAmount(r.amount) ?? 0), 0)
}

export function toInput(row: PackageRow): RequestBuyerInput {
  return {
    entity_id: row.entity_id,
    proposed_name: row.entity_id ? null : row.proposed_name.trim() || null,
    requested_amount: parseAmount(row.amount) ?? 0,
    requested_payment_terms_days: row.days ? Number(row.days) : null,
  }
}

export interface PackageChanges {
  added: RequestBuyerInput[]
  changed: { id: string; fields: Partial<RequestBuyerInput> }[]
  /** A saved bare name that now is a company: goes through its own function. */
  identified: { id: string; entityId: string }[]
  removed: string[]
}

/** What saving has to do, comparing the rows with what they were loaded from. */
export function packageChanges(before: readonly PackageRow[], after: readonly PackageRow[]): PackageChanges {
  const out: PackageChanges = { added: [], changed: [], identified: [], removed: [] }
  const was = new Map(before.map((r) => [r.id, r]))
  for (const row of after) {
    const old = row.id ? was.get(row.id) : undefined
    if (!row.id || !old) {
      if (!isBlank(row)) out.added.push(toInput(row))
      continue
    }
    const now = toInput(row)
    const then = toInput(old)
    const fields: Partial<RequestBuyerInput> = {}
    if (now.requested_amount !== then.requested_amount) fields.requested_amount = now.requested_amount
    if (now.requested_payment_terms_days !== then.requested_payment_terms_days)
      fields.requested_payment_terms_days = now.requested_payment_terms_days
    if (!row.entity_id && now.proposed_name !== then.proposed_name) fields.proposed_name = now.proposed_name
    if (Object.keys(fields).length) out.changed.push({ id: row.id, fields })
    if (row.entity_id && !old.entity_id) out.identified.push({ id: row.id, entityId: row.entity_id })
  }
  const kept = new Set(after.map((r) => r.id))
  for (const r of before) if (r.id && !kept.has(r.id)) out.removed.push(r.id)
  return out
}

export function hasChanges(c: PackageChanges): boolean {
  return Boolean(c.added.length || c.changed.length || c.identified.length || c.removed.length)
}

// ---------------------------------------------------------------------------
// A list pasted from a spreadsheet
// ---------------------------------------------------------------------------

export interface PastedBuyer {
  name: string
  registrationNumber: string | null
  amount: number | null
  days: number | null
  /** Only where it was asked for. */
  overdue?: number | null
}

const HEAD = {
  overdue: /просроч|overdue|past.?due|kechik|muddati o/i,
  reg: /инн|стир|stir|бин|регистр|рег\. ?ном|reg|tax|vat|inn/i,
  days: /отсроч|срок|дн|days|terms|kun|muddat/i,
  amount: /сумм|лимит|оборот|долг|задолж|остат|сальдо|debt|owed|balance|outstanding|qarz|qoldiq|отгруз|реализ|amount|limit|turnover|sales|summa|aylanma/i,
  name: /наимен|назван|байер|покупат|организац|компан|name|buyer|company|debtor|bayer|tashkilot|nomi/i,
}

/**
 * Name, registration number, amount and days from a pasted table. With a head
 * row the columns are read by their titles. Without one: the name is the
 * first column with words; of the figures, a column of whole numbers up to
 * 365 beside a larger one is the days, a column of 8–14 unbroken digits
 * beside another figure column is the registration number, the rest is the
 * amount. A list of debts has the past-due part in place of the days: a zero
 * debt is a figure there, and the second figure column is what is past due.
 */
export function pastedBuyers(text: string, kind: 'amounts' | 'debts' = 'amounts'): PastedBuyer[] {
  const debts = kind === 'debts'
  const cells = pastedCells(text)
  if (!cells.length) return []
  const head = cells[0]!
  const isHead = cells.length > 1 && !head.some((c) => pastedFigure(c) !== null) && head.some((c) => Object.values(HEAD).some((re) => re.test(c)))
  const rows = isHead ? cells.slice(1) : cells
  const width = Math.max(...cells.map((r) => r.length))
  const col: Record<keyof typeof HEAD, number | null> = { overdue: null, name: null, reg: null, amount: null, days: null }
  if (isHead)
    for (const what of [debts ? 'overdue' : 'days', 'reg', 'amount', 'name'] as const) {
      const i = head.findIndex((c, at) => HEAD[what].test(c) && !Object.values(col).includes(at))
      if (i >= 0) col[what] = i
    }
  const taken = (i: number) => Object.values(col).includes(i)
  const column = (i: number) => rows.map((r) => r[i] ?? '').filter(Boolean)
  const figures = Array.from({ length: width }, (_, i) => i).filter((i) => {
    const c = column(i)
    return !taken(i) && c.length > 0 && c.every((v) => pastedFigure(v) !== null)
  })
  // a leading 1, 2, 3 … is the row number of the table, not a figure
  const numbering = figures.find((i) => rows.length > 1 && rows.every((r, at) => pastedFigure(r[i] ?? '') === at + 1))
  const free = figures.filter((i) => i !== numbering)
  if (col.reg === null && free.length > 1) {
    const i = free.find((at) => column(at).every((v) => /^\d{8,14}$/.test(v)))
    if (i !== undefined) col.reg = i
  }
  const rest = () => free.filter((i) => !taken(i))
  if (!debts && col.days === null && (rest().length > 1 || col.amount !== null)) {
    const i = [...rest()].reverse().find((at) => column(at).every((v) => Number.isInteger(pastedFigure(v)) && pastedFigure(v)! >= 0 && pastedFigure(v)! <= 365))
    if (i !== undefined) col.days = i
  }
  if (col.amount === null) col.amount = rest()[0] ?? null
  if (debts && col.overdue === null) col.overdue = rest()[0] ?? null
  if (col.name === null)
    col.name = Array.from({ length: width }, (_, i) => i).find((i) => !taken(i) && column(i).some((v) => /\p{L}{2}/u.test(v))) ?? null
  if (col.name === null) return []
  return rows
    .map((r) => {
      const figure = (i: number | null) => (i === null ? null : pastedFigure(r[i] ?? ''))
      const amount = figure(col.amount)
      const days = figure(col.days)
      return {
        name: r[col.name!] ?? '',
        registrationNumber: (col.reg === null ? '' : (r[col.reg] ?? '')) || null,
        amount: amount !== null && (debts ? amount >= 0 : amount > 0) ? amount : null,
        days: days !== null && days >= 0 ? Math.round(days) : null,
        ...(debts && { overdue: Math.max(figure(col.overdue) ?? 0, 0) }),
      }
    })
    .filter((r) => /\p{L}{2}/u.test(r.name) && !/^(итого|всего|total|jami)\b/i.test(r.name))
}
