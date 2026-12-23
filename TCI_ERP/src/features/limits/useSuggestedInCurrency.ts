/**
 * The engine computes its limit in the currency of the statements it rated
 * (KZT for a Kazakh buyer), while the request is in its own currency.
 * «3,333,248,000 KZT» next to a 300,000 USD request reads as nonsense, so it
 * is shown in the request currency first with the original in brackets — or,
 * when there is no rate, in the original with that said out loud.
 */

import { useLatestRatesFor } from './api'
import { convertAtLatest } from './authority'

/** The engine's suggested limit in the request's currency, converted at the
 * latest rates through UZS (convertAtLatest), for reading only. `value` is
 * what to show in `to`; null when there is none, or no rate to convert. */
export function useSuggestedInCurrency(amount: number | string | null, from: string | null, to: string) {
  const fromRates = useLatestRatesFor(!from || from === to ? '' : from)
  const toRates = useLatestRatesFor(!from || from === to ? '' : to)
  if (amount === null || amount === '' || !from) return { value: null, original: null, state: 'none' as const }
  const original = Number(amount)
  if (from === to) return { value: original, original, state: 'same' as const }
  if (fromRates.isLoading || toRates.isLoading) return { value: null, original, state: 'loading' as const }
  const converted = convertAtLatest(
    original,
    from,
    to,
    [...(fromRates.data ?? []), ...(toRates.data ?? [])],
    new Date().toISOString().slice(0, 10),
  )
  return converted === null
    ? { value: null, original, state: 'noRate' as const }
    : { value: converted, original, state: 'converted' as const }
}
