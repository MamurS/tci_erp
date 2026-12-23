/** Data access for the portal's notices and their receipts (migration 0100). */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { tci } from '../../lib/supabase'
import type { ClientNotice } from './model'

const FEED = ['portal', 'notices'] as const
/** A withdrawn limit takes effect at once: an open portal learns of it within minutes. */
const REFRESH_MS = 3 * 60_000

export function useClientNotices() {
  return useQuery({
    queryKey: FEED,
    refetchInterval: REFRESH_MS,
    refetchOnWindowFocus: true,
    queryFn: async (): Promise<ClientNotice[]> => {
      const { data, error } = await tci().rpc('client_notices')
      if (error) throw error
      return (data ?? []) as unknown as ClientNotice[]
    },
  })
}

export function useMarkNoticesSeen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: ['portal', 'notices-seen'],
    mutationFn: async (keys: string[]) => {
      const { error } = await tci().rpc('client_mark_notices_seen', { p_keys: keys })
      if (error) throw error
    },
    // Not optimistic: «read» is evidence, so it shows only once it is recorded.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: FEED }),
  })
}

export interface NoticeReceipt {
  decision_id: string
  reached_at: string
  portal_users: number
  seen_at: string | null
  seen_by: string | null
}

/** Staff: since when each decision of a request was visible, and who read it. */
export function useLimitNoticeReceipts(requestId: string) {
  return useQuery({
    queryKey: ['limits', 'notice-receipts', requestId],
    queryFn: async (): Promise<NoticeReceipt[]> => {
      const { data, error } = await tci().rpc('limit_notice_receipts', { p_request_id: requestId })
      if (error) throw error
      return (data ?? []) as unknown as NoticeReceipt[]
    },
  })
}
