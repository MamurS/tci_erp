/** Exchange rates (0127): the shapes and the small sums of the rates screen.
 * Which rate is in use is the database's answer (`fx_overview`). */

export interface CurrencyRate {
  code: string
  rate: number | null
  rate_date: string | null
  source: 'cbu' | 'manual' | null
  previous: number | null
  previous_date: string | null
}

export interface FxOverview {
  checked_at: string | null
  cbu_date: string | null
  currencies: CurrencyRate[]
}

export interface RatePoint {
  rate_date: string
  rate_to_uzs: number
}

/** The currencies policies are written in come first, then the alphabet. */
const FIRST = ['USD', 'EUR', 'RUB', 'KZT', 'CNY']

export function orderCurrencies<T extends { code: string }>(rows: readonly T[]): T[] {
  const place = (code: string) => {
    const i = FIRST.indexOf(code)
    return i < 0 ? FIRST.length : i
  }
  return [...rows].sort((a, b) => place(a.code) - place(b.code) || a.code.localeCompare(b.code))
}

/** The move against the rate before it, in soums and as a share. */
export function rateMove(row: Pick<CurrencyRate, 'rate' | 'previous'>): { amount: number; share: number } | null {
  if (row.rate === null || !row.previous) return null
  return { amount: row.rate - row.previous, share: (row.rate - row.previous) / row.previous }
}

/** How many decimals a rate needs to be read: 12 186.46 but 0.4710. */
export function rateDecimals(rate: number): number {
  return rate < 1 ? 4 : 2
}

/** The service asks twice a day; silent for longer, it needs a look. The
 * RATE itself may be older: the Central Bank sets none on holidays. */
export const FEED_SILENT_DAYS = 3

export type FeedState = 'never' | 'silent' | 'current'

export function feedState(checkedAt: string | null, now: number): FeedState {
  if (!checkedAt) return 'never'
  return now - Date.parse(checkedAt) > FEED_SILENT_DAYS * 86_400_000 ? 'silent' : 'current'
}

export const PERIODS = ['90', '365', '730'] as const
export type Period = (typeof PERIODS)[number]
