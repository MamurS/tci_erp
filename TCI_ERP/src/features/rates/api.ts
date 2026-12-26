/** Exchange rates: read from tci, stored by the analytics service alone. */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { QueryClient } from '@tanstack/react-query'

import { analyticsCall } from '../../lib/provisioning'
import { tci } from '../../lib/supabase'
import type { FxOverview, RatePoint } from './model'

const ALL = ['fx']

function refreshRates(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: ALL })
  void queryClient.invalidateQueries({ queryKey: ['fx-latest'] })
}

export function useFxOverview() {
  return useQuery({
    queryKey: [...ALL, 'overview'],
    queryFn: async (): Promise<FxOverview> => {
      const { data, error } = await tci().rpc('fx_overview')
      if (error) throw error
      return data as FxOverview
    },
  })
}

export function useFxHistory(ccy: string, days: number) {
  return useQuery({
    queryKey: [...ALL, 'history', ccy, days],
    queryFn: async (): Promise<RatePoint[]> => {
      const { data, error } = await tci().rpc('fx_history', { p_ccy: ccy, p_days: days })
      if (error) throw error
      return ((data ?? []) as RatePoint[]).map((r) => ({ ...r, rate_to_uzs: Number(r.rate_to_uzs) }))
    },
  })
}

export interface RefreshResult {
  days: number
  failed: number
  remaining: number
}

/** «Обновить сейчас»: the service asks the Central Bank for every day due. */
export function useRefreshRates() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => analyticsCall<RefreshResult>('/fx/refresh', { method: 'POST' }),
    onSettled: () => refreshRates(queryClient),
  })
}

export function useSaveManualRate() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: { ccy: string; date: string; rate: number }) => {
      const { error } = await tci().rpc('save_manual_fx_rate', { p_ccy: input.ccy, p_date: input.date, p_rate: input.rate })
      if (error) throw error
    },
    onSuccess: () => refreshRates(queryClient),
  })
}
