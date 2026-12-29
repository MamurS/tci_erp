/** Data access for debt collection (0142): the view and tables read, functions
 * write. */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { tci } from '../../lib/supabase'
import type {
  CollectionCase,
  CollectionCost,
  CollectionOutcome,
  CollectionStage,
  CollectionStep,
  Conductor,
  CostKind,
  PlanPayment,
  StepKind,
} from './model'

const ALL = ['collections'] as const
const orNull = (v: number | string | null) => (v === null ? null : Number(v))

const caseOf = (r: CollectionCase): CollectionCase => ({
  ...r,
  debt: Number(r.debt),
  collected: Number(r.collected),
  remaining: Number(r.remaining),
  costs: Number(r.costs),
  costs_open: Number(r.costs_open),
  plan_total: orNull(r.plan_total),
  plan_paid: orNull(r.plan_paid),
  plan_missed: orNull(r.plan_missed),
  plan_next_amount: orNull(r.plan_next_amount),
  rate_uzs: orNull(r.rate_uzs),
})

/** Every case (open and closed): a short list, filtered where it is shown. */
export function useCollections(enabled = true) {
  return useQuery({
    queryKey: [...ALL, 'cases'],
    enabled,
    queryFn: async (): Promise<CollectionCase[]> => {
      const { data, error } = await tci().from('v_collection_cases').select('*').order('opened_at', { ascending: false })
      if (error) throw error
      return ((data ?? []) as unknown as CollectionCase[]).map(caseOf)
    },
  })
}

export function useCollectionSteps(caseId: string) {
  return useQuery({
    queryKey: [...ALL, 'steps', caseId],
    queryFn: async (): Promise<CollectionStep[]> => {
      const { data, error } = await tci()
        .from('collection_steps')
        .select('*')
        .eq('case_id', caseId)
        .order('happened_on', { ascending: false })
        .order('created_at', { ascending: false })
      if (error) throw error
      return ((data ?? []) as unknown as CollectionStep[]).map((s) => ({ ...s, amount: orNull(s.amount) }))
    },
  })
}

export function useCollectionCosts(caseId: string) {
  return useQuery({
    queryKey: [...ALL, 'costs', caseId],
    queryFn: async (): Promise<CollectionCost[]> => {
      const { data, error } = await tci()
        .from('collection_costs')
        .select('*')
        .eq('case_id', caseId)
        .order('paid_on', { ascending: false })
        .order('recorded_at', { ascending: false })
      if (error) throw error
      return ((data ?? []) as unknown as CollectionCost[]).map((c) => ({
        ...c,
        amount: Number(c.amount),
        case_amount: Number(c.case_amount),
      }))
    },
  })
}

export function usePlanPayments(planId: string | null) {
  return useQuery({
    queryKey: [...ALL, 'plan', planId],
    enabled: planId !== null,
    queryFn: async (): Promise<PlanPayment[]> => {
      const { data, error } = await tci().from('collection_plan_payments').select('*').eq('plan_id', planId!).order('sequence')
      if (error) throw error
      return ((data ?? []) as unknown as PlanPayment[]).map((p) => ({ ...p, amount: Number(p.amount) }))
    },
  })
}

function useWrite<T, R = unknown>(call: (input: T) => PromiseLike<{ data: unknown; error: unknown }>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: T) => {
      const { data, error } = await call(input)
      if (error) throw error
      return data as R
    },
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ALL }),
        qc.invalidateQueries({ queryKey: ['agenda', 'tasks'] }),
        qc.invalidateQueries({ queryKey: ['receivables', 'movements'] }),
      ]),
  })
}

export const useOpenCollection = () =>
  useWrite<
    {
      claimId: string | null
      notificationId: string | null
      by: Conductor
      agentId: string | null
      agentTerms: string
      nextAction: string
      nextOn: string
      note: string
    },
    string
  >((v) =>
    tci().rpc('open_collection', {
      p_claim_id: v.claimId,
      p_notification_id: v.notificationId,
      p_conducted_by: v.by,
      p_agent_id: v.agentId,
      p_agent_terms: v.agentTerms || null,
      p_next_action: v.nextAction || null,
      p_next_on: v.nextOn || null,
      p_note: v.note || null,
    }),
  )

export const useRecordStep = () =>
  useWrite(
    (v: {
      caseId: string
      kind: StepKind
      on: string
      note: string
      amount: number | null
      shared: boolean
      stage: CollectionStage
      reference: string
      nextAction: string
      nextOn: string
    }) =>
      tci().rpc('record_collection_step', {
        p_case_id: v.caseId,
        p_kind: v.kind,
        p_happened_on: v.on,
        p_note: v.note || null,
        p_amount: v.amount,
        p_shared: v.shared,
        p_stage: v.stage,
        p_reference: v.reference || null,
        p_next_action: v.nextAction || null,
        p_next_on: v.nextOn || null,
      }),
  )

export const useSetConduct = () =>
  useWrite((v: { caseId: string; by: Conductor; agentId: string | null; agentTerms: string; note: string }) =>
    tci().rpc('set_collection_conduct', {
      p_case_id: v.caseId,
      p_conducted_by: v.by,
      p_agent_id: v.agentId,
      p_agent_terms: v.agentTerms || null,
      p_note: v.note || null,
    }),
  )

export const useSetLimitation = () =>
  useWrite((v: { caseId: string; on: string; reason: string }) =>
    tci().rpc('set_collection_limitation', { p_case_id: v.caseId, p_limitation_on: v.on, p_reason: v.reason }),
  )

export const useAgreePlan = () =>
  useWrite((v: { caseId: string; agreedOn: string; payments: { due_on: string; amount: number }[]; note: string }) =>
    tci().rpc('agree_collection_plan', {
      p_case_id: v.caseId,
      p_agreed_on: v.agreedOn,
      p_payments: v.payments,
      p_note: v.note || null,
    }),
  )

export const useEndPlan = () =>
  useWrite((v: { caseId: string; reason: string }) =>
    tci().rpc('end_collection_plan', { p_case_id: v.caseId, p_reason: v.reason }),
  )

export const useRecordCost = () =>
  useWrite(
    (v: { caseId: string; kind: CostKind; amount: number; currency: string; paidOn: string; reference: string; note: string }) =>
      tci().rpc('record_collection_cost', {
        p_case_id: v.caseId,
        p_kind: v.kind,
        p_amount: v.amount,
        p_currency: v.currency,
        p_paid_on: v.paidOn,
        p_reference: v.reference,
        p_note: v.note || null,
      }),
  )

export const useReverseCost = () =>
  useWrite((v: { id: string; note: string }) =>
    tci().rpc('reverse_collection_cost', { p_cost_id: v.id, p_note: v.note }),
  )

export const useCloseCollection = () =>
  useWrite((v: { caseId: string; outcome: CollectionOutcome; note: string }) =>
    tci().rpc('close_collection', { p_case_id: v.caseId, p_outcome: v.outcome, p_note: v.note || null }),
  )

export const useReopenCollection = () =>
  useWrite((v: { caseId: string; reason: string }) =>
    tci().rpc('reopen_collection', { p_case_id: v.caseId, p_reason: v.reason }),
  )
