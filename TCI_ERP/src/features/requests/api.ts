/** Data access for the insurance-request pipeline (migrations 0019, 0020).
 * Every status transition goes through tci.advance_insurance_request; buyer
 * resolution goes through tci.resolve_request_buyer. Nothing here writes a
 * status column directly. */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { exactly, optimistic, rowAt, rowInList, rowInLists, updateRow } from '../../lib/optimistic'
import { tci } from '../../lib/supabase'
import type { PackageChanges } from './packageRows'
import type {
  InsuranceRequest,
  InsuranceRequestHistoryRow,
  InsuranceRequestStatus,
  InsuranceRequestWithRefs,
  ProposedTerms,
  RequestBuyerInput,
  RequestBuyerWithRefs,
} from './types'

const KEYS = {
  requests: ['insurance-requests'] as const,
  request: (id: string) => ['insurance-requests', id] as const,
  buyers: (id: string) => ['insurance-requests', id, 'buyers'] as const,
  history: (id: string) => ['insurance-requests', id, 'history'] as const,
  forEntity: (id: string) => ['insurance-requests', 'for-entity', id] as const,
}

const REQUEST_SELECT =
  '*, legal_entities(name, country_code), insurance_request_buyers(id, requested_amount, resolution_status)'
const BUYER_SELECT = '*, legal_entities(name, country_code)'

function invalidateRequest(
  queryClient: ReturnType<typeof useQueryClient>,
  requestId?: string,
) {
  void queryClient.invalidateQueries({ queryKey: KEYS.requests })
  if (requestId) {
    void queryClient.invalidateQueries({ queryKey: KEYS.request(requestId) })
    void queryClient.invalidateQueries({ queryKey: KEYS.buyers(requestId) })
    void queryClient.invalidateQueries({ queryKey: KEYS.history(requestId) })
  }
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export function useInsuranceRequests() {
  return useQuery({
    queryKey: KEYS.requests,
    queryFn: async (): Promise<InsuranceRequestWithRefs[]> => {
      const { data, error } = await tci()
        .from('insurance_requests')
        .select(REQUEST_SELECT)
        .order('created_at', { ascending: false })
      if (error) throw error
      return (data ?? []) as unknown as InsuranceRequestWithRefs[]
    },
  })
}

export function useInsuranceRequest(id: string) {
  return useQuery({
    queryKey: KEYS.request(id),
    enabled: Boolean(id),
    queryFn: async (): Promise<InsuranceRequestWithRefs | null> => {
      const { data, error } = await tci()
        .from('insurance_requests')
        .select(REQUEST_SELECT)
        .eq('id', id)
        .maybeSingle()
      if (error) throw error
      return data as unknown as InsuranceRequestWithRefs | null
    },
  })
}

export function useRequestBuyers(requestId: string) {
  return useQuery({
    queryKey: KEYS.buyers(requestId),
    enabled: Boolean(requestId),
    queryFn: async (): Promise<RequestBuyerWithRefs[]> => {
      const { data, error } = await tci()
        .from('insurance_request_buyers')
        .select(BUYER_SELECT)
        .eq('request_id', requestId)
        .order('created_at')
      if (error) throw error
      return (data ?? []) as unknown as RequestBuyerWithRefs[]
    },
  })
}

export function useRequestHistory(requestId: string) {
  return useQuery({
    queryKey: KEYS.history(requestId),
    enabled: Boolean(requestId),
    queryFn: async (): Promise<InsuranceRequestHistoryRow[]> => {
      const { data, error } = await tci()
        .from('insurance_request_history')
        .select('*')
        .eq('request_id', requestId)
        .order('changed_at', { ascending: false })
      if (error) throw error
      return (data ?? []) as unknown as InsuranceRequestHistoryRow[]
    },
  })
}

/** Submissions touching an entity: as the applicant, or as a package buyer.
 * Two queries because PostgREST cannot OR across an embedded relation. */
export function useRequestsForEntity(entityId: string) {
  return useQuery({
    queryKey: KEYS.forEntity(entityId),
    enabled: Boolean(entityId),
    queryFn: async (): Promise<
      { request: InsuranceRequestWithRefs; asApplicant: boolean; asBuyer: boolean }[]
    > => {
      const [applicant, asBuyer] = await Promise.all([
        tci().from('insurance_requests').select(REQUEST_SELECT).eq('entity_id', entityId),
        tci()
          .from('insurance_request_buyers')
          .select(`request_id, insurance_requests!inner(${REQUEST_SELECT})`)
          .eq('entity_id', entityId),
      ])
      if (applicant.error) throw applicant.error
      if (asBuyer.error) throw asBuyer.error

      const byId = new Map<
        string,
        { request: InsuranceRequestWithRefs; asApplicant: boolean; asBuyer: boolean }
      >()
      for (const r of (applicant.data ?? []) as unknown as InsuranceRequestWithRefs[]) {
        byId.set(r.id, { request: r, asApplicant: true, asBuyer: false })
      }
      for (const row of (asBuyer.data ?? []) as unknown as {
        insurance_requests: InsuranceRequestWithRefs
      }[]) {
        const r = row.insurance_requests
        if (!r) continue
        const existing = byId.get(r.id)
        if (existing) existing.asBuyer = true
        else byId.set(r.id, { request: r, asApplicant: false, asBuyer: true })
      }
      return [...byId.values()].sort((a, b) =>
        b.request.created_at.localeCompare(a.request.created_at),
      )
    },
  })
}

/** Entities that already carry an EFFECTIVE credit-stage decision raised
 * inside this submission — the client-side mirror of
 * tci.request_credit_complete, used to explain why a transition is blocked. */
export function useRequestCreditCoverage(requestId: string) {
  return useQuery({
    queryKey: ['insurance-requests', requestId, 'credit-coverage'],
    enabled: Boolean(requestId),
    queryFn: async (): Promise<Set<string>> => {
      const { data, error } = await tci()
        .from('credit_limit_requests')
        .select('entity_id, credit_limit_decisions!inner(lifecycle)')
        .eq('insurance_request_id', requestId)
        .eq('credit_limit_decisions.lifecycle', 'effective')
      if (error) throw error
      return new Set(((data ?? []) as { entity_id: string }[]).map((r) => r.entity_id))
    },
  })
}

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

export interface CreateRequestInput {
  entity_id: string
  currency_code: string
  notes: string | null
  buyers: RequestBuyerInput[]
}

/** The submission and its package in one transaction (0107): a buyer the
 * database refuses leaves no empty draft behind. */
export function useCreateInsuranceRequest() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: CreateRequestInput): Promise<InsuranceRequest> => {
      const { data, error } = await tci().rpc('create_insurance_request', {
        p_entity_id: input.entity_id,
        p_currency_code: input.currency_code,
        p_notes: input.notes,
        p_buyers: input.buyers,
      })
      if (error) throw error
      return data as InsuranceRequest
    },
    onSuccess: (request) => invalidateRequest(queryClient, request.id),
  })
}

type AdvanceVars = { requestId: string; to: InsuranceRequestStatus; comment?: string | null }

/** The submission's status paints in its list and on its page at once; the
 * RPC answers with the stored row, which the cache takes. */
export function useAdvanceInsuranceRequest() {
  const queryClient = useQueryClient()
  const toStatus = (row: InsuranceRequestWithRefs, v: AdvanceVars) => ({ ...row, status: v.to })
  return useMutation({
    mutationKey: ['insurance-requests', 'advance'],
    mutationFn: async (input: AdvanceVars): Promise<InsuranceRequest> => {
      const { data, error } = await tci().rpc('advance_insurance_request', {
        p_request_id: input.requestId,
        p_to_status: input.to,
        p_comment: input.comment ?? null,
      })
      if (error) throw error
      return data as InsuranceRequest
    },
    ...optimistic<AdvanceVars, InsuranceRequest>(queryClient, {
      patches: (v) => [
        rowInList<InsuranceRequestWithRefs, AdvanceVars>(KEYS.requests, (x) => x.requestId, toStatus),
        rowAt<InsuranceRequestWithRefs, AdvanceVars>(KEYS.request(v.requestId), toStatus),
        rowInLists<InsuranceRequestWithRefs, AdvanceVars>(['insurance-requests', 'for-entity'], (x) => x.requestId, toStatus),
      ],
      answer: (qc, row, v) => {
        const merge = (old: InsuranceRequestWithRefs) => ({ ...old, ...row })
        qc.setQueryData<InsuranceRequestWithRefs | null>(KEYS.request(v.requestId), (old) => (old ? merge(old) : old))
        qc.setQueryData<InsuranceRequestWithRefs[]>(KEYS.requests, (rows) => rows && updateRow(rows, row.id, merge))
      },
      // The status moves the work to another desk: its Agenda tasks change.
      invalidate: (v) => [KEYS.history(v.requestId), ['insurance-requests', 'for-entity'], ['agenda', 'tasks']],
    }),
  })
}

/** Proposed terms are ordinary column updates guarded by RLS — only the
 * status may not be written this way. */
export function useUpdateProposedTerms(requestId: string) {
  const queryClient = useQueryClient()
  type Vars = Partial<ProposedTerms> & { notes?: string | null }
  return useMutation({
    mutationKey: ['insurance-requests', 'terms'],
    mutationFn: async (fields: Vars) => {
      const { error } = await tci()
        .from('insurance_requests')
        .update(fields)
        .eq('id', requestId)
      if (error) throw error
    },
    // The terms are exactly what was typed: painted at once.
    ...optimistic<Vars, void>(queryClient, {
      patches: () => [rowAt<InsuranceRequestWithRefs, Vars>(KEYS.request(requestId), (row, v) => ({ ...row, ...v }))],
      invalidate: () => [exactly(KEYS.requests)],
    }),
  })
}

/** The package as changed on the screen: what was taken out goes first, so a
 * company moved from one row to another is not in the package twice. */
export function useSaveRequestPackage(requestId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (changes: PackageChanges) => {
      const table = () => tci().from('insurance_request_buyers')
      const check = ({ error }: { error: unknown }) => {
        if (error) throw error
      }
      if (changes.removed.length) check(await table().delete().in('id', changes.removed))
      for (const c of changes.changed) check(await table().update(c.fields).eq('id', c.id))
      for (const c of changes.identified) check(await tci().rpc('resolve_request_buyer', { p_buyer_row_id: c.id, p_entity_id: c.entityId }))
      if (changes.added.length)
        check(
          await table().insert(
            changes.added.map((b) => ({ ...b, request_id: requestId, resolution_status: b.entity_id ? 'ready' : 'pending_entity' })),
          ),
        )
    },
    // Settled, not success: part of it may be saved when a later row is refused.
    onSettled: () => {
      invalidateRequest(queryClient, requestId)
      void queryClient.invalidateQueries({ queryKey: ['agenda', 'tasks'] })
    },
  })
}

export function useResolveRequestBuyer(requestId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: { buyerRowId: string; entityId: string }) => {
      const { error } = await tci().rpc('resolve_request_buyer', {
        p_buyer_row_id: input.buyerRowId,
        p_entity_id: input.entityId,
      })
      if (error) throw error
    },
    onSuccess: () => {
      invalidateRequest(queryClient, requestId)
      void queryClient.invalidateQueries({ queryKey: ['agenda', 'tasks'] })
      void queryClient.invalidateQueries({ queryKey: ['data'] })
    },
  })
}

/** Issuing the policy an accepted submission agreed to (migration 0023).
 * The function is transactional and refuses a second bind — nothing here
 * retries or guesses. Invalidates the policy lists too, because a policy
 * appeared. */
export function useBindInsuranceRequest(requestId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: {
      policyNumber: string
      inceptionDate: string
      expiryDate: string
    }): Promise<{ id: string; policy_number: string }> => {
      const { data, error } = await tci().rpc('bind_insurance_request', {
        p_request_id: requestId,
        p_policy_number: input.policyNumber,
        p_inception_date: input.inceptionDate,
        p_expiry_date: input.expiryDate,
      })
      if (error) throw error
      return data as { id: string; policy_number: string }
    },
    onSuccess: () => {
      invalidateRequest(queryClient, requestId)
      void queryClient.invalidateQueries({ queryKey: ['policies'] })
      void queryClient.invalidateQueries({ queryKey: ['agenda'] })
      // The package's limit requests just changed scope from the submission
      // to the new policy, so every effective-limit read is stale.
      void queryClient.invalidateQueries({ queryKey: ['effective-limits'] })
      void queryClient.invalidateQueries({ queryKey: ['limit-requests'] })
    },
  })
}

/** The submission a policy was issued from, for the policy page's
 * «Создан из заявки …» line. Null for a policy captured by hand. */
export function usePolicyOriginRequest(policyId: string) {
  return useQuery({
    queryKey: ['insurance-requests', 'for-policy', policyId],
    enabled: Boolean(policyId),
    queryFn: async (): Promise<{ id: string; request_number: string } | null> => {
      const { data, error } = await tci()
        .from('insurance_requests')
        .select('id, request_number')
        .eq('bound_policy_id', policyId)
        .maybeSingle()
      if (error) throw error
      return (data as { id: string; request_number: string } | null) ?? null
    },
  })
}
