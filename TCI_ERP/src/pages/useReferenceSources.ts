/** The outside data the decisions rest on, and whether each is current: the
 * sanctions lists, the OECD country list and the exchange rates. The lists'
 * own views say when they are stale; the rates by when the Central Bank was
 * last asked, since it sets none on holidays. */

import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { todayIso } from '../components/ui/dateEntry'
import { useCountryRisk } from '../features/risk/api'
import { useSanctionsLists } from '../features/sanctions/api'
import { useListName } from '../features/sanctions/useListName'
import { oecdListState } from '../features/sectors/model'
import { tci } from '../lib/supabase'
import { fxState } from './roleBoards'
import type { SourceState } from './roleBoards'

export interface ReferenceSource {
  key: string
  name: string
  date: string | null
  state: SourceState
  to?: string
}

export function useReferenceSources(): { data: ReferenceSource[] | undefined; isError: boolean } {
  const { t } = useTranslation()
  const listName = useListName()
  const lists = useSanctionsLists()
  const countries = useCountryRisk()
  const fx = useQuery({
    queryKey: ['fx-latest', 'any'],
    queryFn: async (): Promise<{ date: string | null; checked: string | null }> => {
      const [rate, feed] = await Promise.all([
        tci().from('fx_rates').select('rate_date').order('rate_date', { ascending: false }).limit(1),
        tci().from('fx_feed_days').select('checked_at').order('checked_at', { ascending: false }).limit(1),
      ])
      if (rate.error) throw rate.error
      if (feed.error) throw feed.error
      return {
        date: ((rate.data ?? [])[0]?.rate_date as string | undefined) ?? null,
        checked: ((feed.data ?? [])[0]?.checked_at as string | undefined) ?? null,
      }
    },
  })
  const isError = lists.isError || countries.isError || fx.isError
  if (!lists.data || !countries.data || fx.data === undefined) return { data: undefined, isError }
  const oecd = oecdListState(countries.data)
  const rows: ReferenceSource[] = [
    {
      key: 'fx',
      name: t('dashboard.board.fxRates'),
      date: fx.data.date,
      state: fxState(fx.data.date, fx.data.checked, todayIso()),
      to: '/admin?tab=rates',
    },
    ...lists.data
      .filter((l) => l.required || l.import_id !== null)
      .map((l) => ({
        key: l.list_key,
        name: listName(l.list_key),
        date: l.published_at,
        state: (l.import_id === null ? 'missing' : l.stale ? 'stale' : 'current') as SourceState,
        to: '/sanctions?view=lists',
      })),
    {
      key: 'oecd',
      name: t('dashboard.board.oecdList'),
      date: oecd.effective,
      state: oecd.state === 'none' ? 'missing' : oecd.state,
      to: '/sectors?view=countries',
    },
  ]
  // What needs a person first; the order above otherwise.
  return { data: rows.sort((a, b) => Number(a.state === 'current') - Number(b.state === 'current')), isError }
}
