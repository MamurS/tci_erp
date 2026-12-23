/** Data access for policy renewal (0103). */

import { useMutation, useQueryClient } from '@tanstack/react-query'

import { tci } from '../../../lib/supabase'

function useInvalidate() {
  const queryClient = useQueryClient()
  return () => {
    for (const queryKey of [['policies'], ['portfolio'], ['agenda'], ['entities']])
      void queryClient.invalidateQueries({ queryKey })
  }
}

export function useRenewPolicy(policyId: string) {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async (v: { number: string; inception: string; expiry: string }): Promise<string> => {
      const { data, error } = await tci().rpc('renew_policy', {
        p_policy_id: policyId,
        p_policy_number: v.number,
        p_inception_date: v.inception,
        p_expiry_date: v.expiry,
      })
      if (error) throw error
      return data as string
    },
    onSuccess: invalidate,
  })
}

export function useDeclineRenewal(policyId: string) {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async (reason: string): Promise<void> => {
      const { error } = await tci().rpc('decline_policy_renewal', { p_policy_id: policyId, p_reason: reason })
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}
