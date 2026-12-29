/** The person's idle limit as the database holds it (0150). */

import { useQuery } from '@tanstack/react-query'

import { tci } from '../lib/supabase'
import { useAuth } from './AuthContext'
import { parseIdleLimits } from './idle'

export const IDLE_KEY = ['idle-logout'] as const

export function useIdleLimits() {
  const { session } = useAuth()
  const userId = session?.user.id ?? null
  return useQuery({
    queryKey: [...IDLE_KEY, userId],
    enabled: Boolean(userId),
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await tci().rpc('my_idle_logout')
      if (error) throw error
      return parseIdleLimits(data)
    },
  })
}
