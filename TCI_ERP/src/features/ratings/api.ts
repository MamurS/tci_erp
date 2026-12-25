import { useQuery } from '@tanstack/react-query'

import { tci } from '../../lib/supabase'
import type { CurrentRating, LiveAdtRow } from './views'

// Under 'limits', so every rating, ADT and decision mutation refreshes them.
export function useCurrentRatings() {
  return useQuery({
    queryKey: ['limits', 'workbench', 'current-ratings'],
    queryFn: async (): Promise<CurrentRating[]> => {
      const { data, error } = await tci().from('v_current_ratings').select('*').order('buyer_name')
      if (error) throw error
      return (data ?? []) as unknown as CurrentRating[]
    },
  })
}

export function useLiveAdts() {
  return useQuery({
    queryKey: ['limits', 'workbench', 'live-adts'],
    queryFn: async (): Promise<LiveAdtRow[]> => {
      const { data, error } = await tci().from('v_live_adts').select('*')
      if (error) throw error
      return (data ?? []) as unknown as LiveAdtRow[]
    },
  })
}
