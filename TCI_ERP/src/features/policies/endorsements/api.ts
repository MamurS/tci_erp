/** Data access for policy endorsements (0102). Every write is a function; the
 * answer decides the policy's terms, so nothing is painted ahead of it. */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { QueryClient } from '@tanstack/react-query'

import { tci } from '../../../lib/supabase'
import type { ClientEndorsement, EndorsableTerm, StaffEndorsement, TermValue } from './model'

const STAFF = ['policies', 'endorsements'] as const
const CLIENT = ['portal', 'endorsements'] as const

export function usePolicyEndorsements(policyId: string) {
  return useQuery({
    queryKey: [...STAFF, policyId],
    queryFn: async (): Promise<StaffEndorsement[]> => {
      const { data, error } = await tci()
        .from('policy_endorsements')
        .select('*')
        .eq('policy_id', policyId)
        .order('endorsement_number', { ascending: false })
      if (error) throw error
      return (data ?? []) as unknown as StaffEndorsement[]
    },
  })
}

export function useMyEndorsements() {
  return useQuery({
    queryKey: CLIENT,
    queryFn: async (): Promise<ClientEndorsement[]> => {
      const { data, error } = await tci()
        .from('v_client_endorsements')
        .select('*')
        .order('proposed_at', { ascending: false })
      if (error) throw error
      return (data ?? []) as unknown as ClientEndorsement[]
    },
  })
}

function refresh(queryClient: QueryClient) {
  for (const queryKey of [['policies'], ['premium'], ['portfolio'], ['agenda'], ['portal'], ['notices']])
    void queryClient.invalidateQueries({ queryKey })
}

function useCall<TVars>(fn: string, args: (vars: TVars) => Record<string, unknown>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (vars: TVars): Promise<void> => {
      const { error } = await tci().rpc(fn, args(vars))
      if (error) throw error
    },
    onSettled: () => refresh(queryClient),
  })
}

export function useProposeEndorsement(policyId: string) {
  return useCall<{ effectiveDate: string; changes: Partial<Record<EndorsableTerm, TermValue>>; reason: string }>(
    'propose_policy_endorsement',
    (v) => ({ p_policy_id: policyId, p_effective_date: v.effectiveDate, p_changes: v.changes, p_reason: v.reason }),
  )
}

export function useRecordEndorsementAnswer() {
  return useCall<{ id: string; accept: boolean; consentDate: string | null; note: string }>(
    'record_endorsement_answer',
    (v) => ({ p_id: v.id, p_accept: v.accept, p_consent_date: v.consentDate, p_note: v.note }),
  )
}

export function useWithdrawEndorsement() {
  return useCall<{ id: string; reason: string }>('withdraw_policy_endorsement', (v) => ({ p_id: v.id, p_reason: v.reason }))
}

export function useAnswerEndorsement() {
  return useCall<{ id: string; accept: boolean; comment: string }>('client_answer_endorsement', (v) => ({
    p_id: v.id,
    p_accept: v.accept,
    p_comment: v.comment.trim() || null,
  }))
}
