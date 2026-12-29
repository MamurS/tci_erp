/**
 * What the accounting department takes into its own program (0129), pure: the
 * bills and the money of a period as the database lists them, their totals and
 * the sheet they leave in. Nothing is worked out here — a correction already
 * comes as its own row with a minus.
 */

export const MOVEMENT_KINDS = [
  'premium_bill',
  'premium_bill_void',
  'premium_payment',
  'premium_refund',
  'claim_payment',
  'recovery',
  'recovery_costs',
  'recovery_share',
  'reinsurance',
  'broker_commission',
  'broker_payment',
] as const
export type MovementKind = (typeof MOVEMENT_KINDS)[number]

export const FLOWS = ['accrued', 'received', 'paid'] as const
export type Flow = (typeof FLOWS)[number]

export interface Movement {
  movement_id: string
  kind: MovementKind
  flow: Flow
  moved_on: string
  document: string | null
  counterparty: string | null
  tax_id: string | null
  country_code: string | null
  policy_number: string | null
  claim_number: string | null
  currency_code: string
  amount: number
  rate_uzs: number | null
  amount_uzs: number | null
  note: string | null
}

const DAY = 86_400_000
/** At most one year, as tci.accounting_movements accepts. */
export function validPeriod(from: string, to: string): boolean {
  const days = (Date.parse(to) - Date.parse(from)) / DAY
  return days >= 0 && days <= 366
}

export const PERIODS = ['thisMonth', 'lastMonth', 'lastQuarter'] as const
export type Period = (typeof PERIODS)[number]

/** First and last day of a period, counted from `today` (YYYY-MM-DD). */
export function periodDates(period: Period, today: string): { from: string; to: string } {
  const [y, m] = today.split('-').map(Number) as [number, number]
  const iso = (month: number, day: number) => new Date(Date.UTC(y, month, day)).toISOString().slice(0, 10)
  if (period === 'thisMonth') return { from: iso(m - 1, 1), to: today }
  if (period === 'lastMonth') return { from: iso(m - 2, 1), to: iso(m - 1, 0) }
  const quarter = Math.floor((m - 1) / 3) * 3
  return { from: iso(quarter - 3, 1), to: iso(quarter, 0) }
}

export interface FlowTotal {
  flow: Flow
  uzs: number
  count: number
  missingRates: number
}

/** One total per flow in UZS; a movement without a rate is counted apart. */
export function flowTotals(rows: readonly Movement[]): FlowTotal[] {
  return FLOWS.map((flow) => {
    const own = rows.filter((r) => r.flow === flow)
    return {
      flow,
      uzs: own.reduce((sum, r) => sum + Math.round((r.amount_uzs ?? 0) * 100), 0) / 100,
      count: own.length,
      missingRates: own.filter((r) => r.amount_uzs === null).length,
    }
  })
}

/** The columns of the exported sheet, in order; i18n keys under
 * `receivables.accounting.columns`. The last one is the record's own id: a
 * second export of a period repeats it, so nothing is taken in twice. */
export const SHEET_COLUMNS = [
  'date', 'kind', 'document', 'counterparty', 'taxId', 'country', 'policy', 'claim',
  'accrued', 'received', 'paid', 'currency', 'rate', 'uzs', 'note', 'id',
] as const

/** A text a spreadsheet would run as a formula is kept a text. */
const plain = (v: string | null) => (v && /^[=+\-@\t]/.test(v) ? `'${v}` : v)

export function sheetRow(m: Movement, kind: string): (string | number | null)[] {
  return [
    m.moved_on, kind, plain(m.document), plain(m.counterparty), plain(m.tax_id), m.country_code, plain(m.policy_number), m.claim_number,
    ...FLOWS.map((f) => (f === m.flow ? m.amount : null)),
    m.currency_code, m.rate_uzs, m.amount_uzs, plain(m.note), m.movement_id,
  ]
}
