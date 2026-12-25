/** Data access for reserves (0117): the database calculates, this reads. */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { useAuth } from '../../auth/AuthContext'
import { actsAs } from '../../lib/roleGrouping'
import { tci } from '../../lib/supabase'
import { RESERVE_READERS } from './model'
import type { Assumptions, ClaimEstimate, ComponentSum, ReserveLine, RunOff, Valuation } from './model'

const ALL = ['reserves'] as const

function useReader(): boolean {
  const { roles } = useAuth()
  return actsAs(roles, ...RESERVE_READERS)
}

const LINE_NUMBERS = ['statutory', 'estimate', 'ceded_statutory', 'ceded_estimate', 'rate_uzs'] as const

function toLine(raw: unknown): ReserveLine {
  const row = { ...(raw as ReserveLine) }
  for (const k of LINE_NUMBERS) if (row[k] !== null) row[k] = Number(row[k])
  return row
}

export function useReservePosition(asOf: string) {
  const reader = useReader()
  return useQuery({
    queryKey: [...ALL, 'position', asOf],
    enabled: reader && asOf !== '',
    placeholderData: (previous) => previous,
    queryFn: async (): Promise<ReserveLine[]> => {
      const { data, error } = await tci().rpc('reserve_position', { p_as_of: asOf })
      if (error) throw error
      return ((data ?? []) as unknown[]).map(toLine)
    },
  })
}

export function useValuations() {
  const reader = useReader()
  return useQuery({
    queryKey: [...ALL, 'valuations'],
    enabled: reader,
    queryFn: async (): Promise<Valuation[]> => {
      const { data, error } = await tci()
        .from('v_reserve_valuations')
        .select('*')
        .order('as_of', { ascending: false })
        .order('created_at', { ascending: false })
      if (error) throw error
      return ((data ?? []) as unknown as Valuation[]).map((v) => ({
        ...v,
        components: v.components.map(
          (c): ComponentSum => ({
            component: c.component,
            statutory: Number(c.statutory),
            estimate: Number(c.estimate),
            ceded_statutory: Number(c.ceded_statutory),
            ceded_estimate: Number(c.ceded_estimate),
          }),
        ),
      }))
    },
  })
}

export function useValuationLines(id: string) {
  const reader = useReader()
  return useQuery({
    queryKey: [...ALL, 'lines', id],
    enabled: reader && id !== '',
    queryFn: async (): Promise<ReserveLine[]> => {
      const { data, error } = await tci().from('v_reserve_valuation_lines').select('*').eq('valuation_id', id)
      if (error) throw error
      return ((data ?? []) as unknown[]).map(toLine)
    },
  })
}

export function useRunOff() {
  const reader = useReader()
  return useQuery({
    queryKey: [...ALL, 'runoff'],
    enabled: reader,
    queryFn: async (): Promise<RunOff[]> => {
      const { data, error } = await tci().rpc('reserve_runoff')
      if (error) throw error
      return ((data ?? []) as RunOff[]).map((r) => ({
        ...r,
        reserved: Number(r.reserved),
        paid_since: Number(r.paid_since),
        remaining: Number(r.remaining),
        result: Number(r.result),
      }))
    },
  })
}

/** The claims desk's own estimates of one claim, the latest first. */
export function useClaimEstimates(claimId: string) {
  const reader = useReader()
  return useQuery({
    queryKey: [...ALL, 'estimates', claimId],
    enabled: reader && claimId !== '',
    queryFn: async (): Promise<ClaimEstimate[]> => {
      const { data, error } = await tci()
        .from('claim_estimates')
        .select('id, loss_amount, recovery_amount, reason, created_at')
        .eq('claim_id', claimId)
        .order('created_at', { ascending: false })
      if (error) throw error
      const n = (v: unknown) => (v === null ? null : Number(v))
      return ((data ?? []) as ClaimEstimate[]).map((e) => ({
        ...e,
        loss_amount: n(e.loss_amount),
        recovery_amount: n(e.recovery_amount),
      }))
    },
  })
}

export function useReserveAssumptions() {
  const reader = useReader()
  return useQuery({
    queryKey: [...ALL, 'assumptions'],
    enabled: reader,
    queryFn: async (): Promise<Assumptions> => {
      const { data, error } = await tci().from('workflow_settings').select('reserve_assumptions').single()
      if (error) throw error
      return (data as unknown as { reserve_assumptions: Assumptions }).reserve_assumptions
    },
  })
}

function useWrite<TVars, TResult = unknown>(fn: string, args: (vars: TVars) => Record<string, unknown>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (vars: TVars): Promise<TResult> => {
      const { data, error } = await tci().rpc(fn, args(vars))
      if (error) throw error
      return data as TResult
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ALL })
      void queryClient.invalidateQueries({ queryKey: ['agenda', 'tasks'] })
    },
  })
}

export function useFixValuation() {
  return useWrite<{ asOf: string; note: string }, string>('fix_reserve_valuation', (v) => ({
    p_as_of: v.asOf,
    p_note: v.note || null,
  }))
}
export function useCancelValuation() {
  return useWrite<{ id: string; reason: string }>('cancel_reserve_valuation', (v) => ({ p_id: v.id, p_reason: v.reason }))
}
export function useSetClaimEstimate() {
  return useWrite<{ claimId: string; loss: number | null; recovery: number | null; reason: string }>(
    'set_claim_estimate',
    (v) => ({ p_claim_id: v.claimId, p_loss: v.loss, p_recovery: v.recovery, p_reason: v.reason }),
  )
}
export function useSetAssumptions() {
  return useWrite<Assumptions>('set_reserve_assumptions', (v) => ({ p_assumptions: v }))
}
