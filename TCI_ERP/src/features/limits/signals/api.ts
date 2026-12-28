import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { tci } from '../../../lib/supabase'
import { sortWatched } from './model'
import type { Outcome, WatchedBuyer } from './model'

const KEY = ['limits', 'signals'] as const

export function useBuyerWatchlist(enabled = true) {
  return useQuery({
    queryKey: KEY,
    enabled,
    queryFn: async (): Promise<WatchedBuyer[]> => {
      const { data, error } = await tci().rpc('buyer_watchlist')
      if (error) throw error
      const rows = (data ?? []) as WatchedBuyer[]
      return sortWatched(rows.map((r) => ({ ...r, exposure_uzs: Number(r.exposure_uzs ?? 0) })))
    },
  })
}

export function useAnswerSignals() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (i: { entityId: string; outcome: Outcome; note: string; seen: string[]; nextOn: string }) => {
      const { error } = await tci().rpc('review_buyer_signals', {
        p_entity: i.entityId,
        p_outcome: i.outcome,
        p_note: i.note,
        p_seen: i.seen,
        p_next_on: i.nextOn || null,
      })
      if (error) throw error
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: KEY })
      void qc.invalidateQueries({ queryKey: ['agenda', 'tasks'] })
    },
  })
}
