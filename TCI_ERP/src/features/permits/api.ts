/** Data access for payment permits (0148): functions only. */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { tci } from '../../lib/supabase'
import type { Clearance, Permit } from './model'

const ALL = ['permits'] as const

const permitOf = (p: Permit): Permit => ({ ...p, amount: Number(p.amount) })

export function usePermits() {
  return useQuery({
    queryKey: [...ALL, 'list'],
    queryFn: async (): Promise<Permit[]> => {
      const { data, error } = await tci().rpc('payment_permit_list', {})
      if (error) throw error
      return ((data ?? []) as unknown as Permit[]).map(permitOf)
    },
  })
}

/** Of a claim's payments, or of a policy's premium refunds. */
export type PaymentTarget = { claimId: string } | { policyId: string }
const args = (t: PaymentTarget) => ({
  p_claim_id: 'claimId' in t ? t.claimId : null,
  p_policy_id: 'policyId' in t ? t.policyId : null,
})

export function useClearance(target: PaymentTarget, enabled = true) {
  return useQuery({
    enabled,
    queryKey: [...ALL, 'clearance', args(target)],
    queryFn: async (): Promise<Clearance> => {
      const { data, error } = await tci().rpc('payment_clearance', args(target))
      if (error) throw error
      const c = data as unknown as Clearance
      return { ...c, open: c.open ? permitOf(c.open) : null }
    },
  })
}

function useWrite<T>(call: (input: T) => PromiseLike<{ error: unknown }>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: T) => {
      const { error } = await call(input)
      if (error) throw error
    },
    onSuccess: () =>
      Promise.all([qc.invalidateQueries({ queryKey: ALL }), qc.invalidateQueries({ queryKey: ['agenda', 'tasks'] })]),
  })
}

export const useRequestPermit = () =>
  useWrite((v: { target: PaymentTarget; amount: number; reason: string }) =>
    tci().rpc('request_payment_permit', { ...args(v.target), p_amount: v.amount, p_reason: v.reason }),
  )

export const useAnswerPermit = () =>
  useWrite((v: { id: string; allow: boolean; reason: string }) =>
    tci().rpc('answer_payment_permit', { p_permit_id: v.id, p_allow: v.allow, p_reason: v.reason }),
  )

export const useCancelPermit = () =>
  useWrite((id: string) => tci().rpc('cancel_payment_permit', { p_permit_id: id }))
