/** Rates at a statement's date: stored ones first, then the Central Bank's
 * through the analytics service, which stores the whole day itself (0127). */

import { useQuery } from '@tanstack/react-query'

import { analyticsCall } from '../../../lib/provisioning'
import { tci } from '../../../lib/supabase'
import { rateKey } from './fx'
import type { RateNeed } from './fx'

const ANALYTICS_URL: string =
  import.meta.env.VITE_ANALYTICS_API_URL ?? 'http://localhost:8000'

export interface FxRateRow {
  currency_code: string
  rate_to_uzs: number
  rate_date: string
  source: 'cbu' | 'manual'
}

async function fetchStoredRates(needs: RateNeed[]): Promise<Map<string, FxRateRow>> {
  if (!needs.length) return new Map()
  const currencies = [...new Set(needs.map((n) => n.currency_code))]
  const dates = [...new Set(needs.map((n) => n.rate_date))]
  const { data, error } = await tci()
    .from('fx_rates')
    .select('currency_code, rate_to_uzs, rate_date, source')
    .in('currency_code', currencies)
    .in('rate_date', dates)
  if (error) throw error

  const map = new Map<string, FxRateRow>()
  for (const row of (data ?? []) as unknown as FxRateRow[]) {
    const key = rateKey(row.currency_code, row.rate_date)
    const existing = map.get(key)
    // Prefer CBU over manual when both exist.
    if (!existing || (existing.source === 'manual' && row.source === 'cbu')) {
      map.set(key, { ...row, rate_to_uzs: Number(row.rate_to_uzs) })
    }
  }
  return map
}

/** One day, stored by the service. Where it cannot store (the demo site has no
 * service of its own), the single rate is still shown, just not kept. */
async function fetchCbuDay(date: string, currencies: string[]): Promise<Record<string, number>> {
  try {
    const day = await analyticsCall<{ rates_to_uzs: Record<string, number> }>(`/fx/day?date=${date}`, { method: 'POST' })
    return day.rates_to_uzs
  } catch {
    const single = await Promise.all(currencies.map(async (ccy) => [ccy, await fetchCbuRate(ccy, date)] as const))
    return Object.fromEntries(single.filter((r): r is readonly [string, number] => r[1] !== null))
  }
}

async function fetchCbuRate(ccy: string, date: string): Promise<number | null> {
  try {
    const response = await fetch(`${ANALYTICS_URL}/fx?ccy=${encodeURIComponent(ccy)}&date=${date}`)
    if (!response.ok) return null
    return ((await response.json()) as { rate_to_uzs: number }).rate_to_uzs
  } catch {
    return null
  }
}

/**
 * Resolve all needed rates: stored first, then CBU via the analytics proxy
 * (which stores the day). Returns the lookup map; pairs still missing need
 * manual entry.
 */
export function useFxRates(needs: RateNeed[]) {
  const key = needs
    .map((n) => rateKey(n.currency_code, n.rate_date))
    .sort()
    .join(',')

  return useQuery({
    queryKey: ['fx', key],
    enabled: needs.length > 0,
    staleTime: 5 * 60 * 1000,
    queryFn: async (): Promise<Record<string, number>> => {
      const stored = await fetchStoredRates(needs)
      const result: Record<string, number> = {}
      const unresolved: RateNeed[] = []

      for (const need of needs) {
        const hit = stored.get(rateKey(need.currency_code, need.rate_date))
        if (hit) result[rateKey(need.currency_code, need.rate_date)] = hit.rate_to_uzs
        else unresolved.push(need)
      }

      const dates = [...new Set(unresolved.map((n) => n.rate_date))]
      await Promise.all(
        dates.map(async (date) => {
          const wanted = unresolved.filter((n) => n.rate_date === date).map((n) => n.currency_code)
          const day = await fetchCbuDay(date, wanted)
          for (const ccy of wanted) if (day[ccy]) result[rateKey(ccy, date)] = day[ccy]
        }),
      )
      return result
    },
  })
}

/** USD rate for a statement currency at a date, from resolved rates.
 * Returns units of statement currency per 1 USD (engine convention). */
export function usdRateFor(
  currencyCode: string,
  date: string,
  rates: Record<string, number> | undefined,
): number | null {
  if (currencyCode === 'USD') return 1
  const usdToUzs = rates?.[rateKey('USD', date)]
  if (!usdToUzs) return null
  if (currencyCode === 'UZS') return usdToUzs
  const ccyToUzs = rates?.[rateKey(currencyCode, date)]
  if (!ccyToUzs) return null
  return usdToUzs / ccyToUzs
}
