/** The person's saved views on the server (0128). Its own query, as the theme
 * and the tour: a database without the column leaves the button out. */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { useAuth } from '../../auth/AuthContext'
import { tci } from '../../lib/supabase'
import { parseViews } from './savedViews'
import type { SavedView } from './savedViews'

const key = (userId: string) => ['ui-saved-views', userId] as const

export function useSavedViews() {
  const { session } = useAuth()
  const userId = session?.user.id ?? ''
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: key(userId),
    enabled: Boolean(userId),
    staleTime: Infinity,
    retry: false,
    queryFn: async (): Promise<SavedView[]> => {
      const { data, error } = await tci().from('user_profiles').select('ui_saved_views').eq('user_id', userId).maybeSingle()
      if (error) throw error
      return parseViews((data as { ui_saved_views: unknown } | null)?.ui_saved_views)
    },
  })
  const save = useMutation({
    mutationKey: ['ui-saved-views', 'save'],
    scope: { id: 'ui-saved-views' },
    mutationFn: async (next: SavedView[]) => {
      const { error } = await tci().from('user_profiles').update({ ui_saved_views: next }).eq('user_id', userId)
      if (error) throw error
    },
    onMutate: (next) => {
      const before = queryClient.getQueryData<SavedView[]>(key(userId))
      queryClient.setQueryData(key(userId), next)
      return { before }
    },
    onError: (_error, _next, context) => {
      queryClient.setQueryData(key(userId), context?.before ?? [])
    },
  })
  return { available: query.isSuccess, views: query.data ?? [], save }
}
