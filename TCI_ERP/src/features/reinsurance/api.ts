/** Data access for reinsurance (0109): the views read, the functions write. */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { useAuth } from '../../auth/AuthContext'
import { tci } from '../../lib/supabase'
import { REINSURANCE_READERS, savePayload } from './model'
import type {
  Acceptance,
  BuyerRetention,
  ClaimShare,
  Layer,
  Participant,
  Preflight,
  Treaty,
  TreatyDraft,
} from './model'

const ALL = ['reinsurance'] as const

function useReader(): boolean {
  const { actingRole } = useAuth()
  return actingRole !== null && REINSURANCE_READERS.includes(actingRole)
}

/** Numerics arrive as numbers or strings, depending on their size. */
function numeric<T extends object>(row: T, keys: readonly (keyof T)[]): T {
  const out = { ...row }
  for (const k of keys)
    if (out[k] !== null && out[k] !== undefined) out[k] = Number(out[k]) as T[keyof T]
  return out
}

export function useTreaties() {
  const reader = useReader()
  return useQuery({
    queryKey: [...ALL, 'treaties'],
    enabled: reader,
    queryFn: async (): Promise<Treaty[]> => {
      const { data, error } = await tci().from('v_reinsurance_treaties').select('*')
      if (error) throw error
      return ((data ?? []) as unknown as Treaty[]).map((r) => ({
        ...numeric(r, [
          'cession_pct',
          'max_buyer_liability',
          'commission_pct',
          'sl_attachment_pct',
          'sl_limit_pct',
          'ceded_premium_uzs',
          'commission_uzs',
          'ceded_losses_uzs',
          'net_premium_uzs',
          'net_losses_uzs',
        ]),
        participants: r.participants.map((p) => numeric<Participant>(p, ['share_pct'])),
        layers: r.layers.map((l) =>
          numeric<Layer>(l, ['retention', 'layer_limit', 'deposit_premium', 'rate_pct']),
        ),
      }))
    },
  })
}

export function useBuyerRetentions() {
  const reader = useReader()
  return useQuery({
    queryKey: [...ALL, 'buyers'],
    enabled: reader,
    queryFn: async (): Promise<BuyerRetention[]> => {
      const { data, error } = await tci().from('v_reinsurance_buyers').select('*')
      if (error) throw error
      return ((data ?? []) as unknown as BuyerRetention[]).map((r) =>
        numeric(r, [
          'gross_uzs',
          'quota_share_uzs',
          'excess_uzs',
          'net_uzs',
          'over_capacity_uzs',
          'excluded_uzs',
          'unattached_uzs',
        ]),
      )
    },
  })
}

export function useAcceptances() {
  const reader = useReader()
  return useQuery({
    queryKey: [...ALL, 'acceptances'],
    enabled: reader,
    queryFn: async (): Promise<Acceptance[]> => {
      const { data, error } = await tci()
        .from('v_reinsurance_acceptances')
        .select('*')
        .order('valid_from', { ascending: false })
      if (error) throw error
      return ((data ?? []) as unknown as Acceptance[]).map((r) => numeric(r, ['max_liability']))
    },
  })
}

export function useClaimShares() {
  const reader = useReader()
  return useQuery({
    queryKey: [...ALL, 'claims'],
    enabled: reader,
    queryFn: async (): Promise<ClaimShare[]> => {
      const { data, error } = await tci()
        .from('v_reinsurance_claims')
        .select('*')
        .order('loss_date', { ascending: false })
      if (error) throw error
      return ((data ?? []) as unknown as ClaimShare[]).map((r) =>
        numeric(r, ['incurred', 'qs_incurred', 'xl_incurred', 'net_incurred', 'rate_uzs']),
      )
    },
  })
}

/** What the limit being decided would leave with the company. */
export function useReinsurancePreflight(args: {
  entityId: string
  scopeId: string | null
  amount: number | null
  currency: string
  terms: number | null
}) {
  const reader = useReader()
  const { entityId, scopeId, amount, currency, terms } = args
  return useQuery({
    queryKey: [...ALL, 'preflight', entityId, scopeId, amount, currency, terms],
    enabled: reader && scopeId !== null && amount !== null && amount > 0,
    placeholderData: (previous) => previous,
    queryFn: async (): Promise<Preflight> => {
      const { data, error } = await tci().rpc('reinsurance_preflight', {
        p_entity_id: entityId,
        p_scope_id: scopeId!,
        p_amount: amount!,
        p_currency: currency,
        p_terms: terms,
      })
      if (error) throw error
      return data as Preflight
    },
  })
}

function useWrite<TVars, TResult = unknown>(
  fn: string,
  args: (vars: TVars) => Record<string, unknown>,
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (vars: TVars): Promise<TResult> => {
      const { data, error } = await tci().rpc(fn, args(vars))
      if (error) throw error
      return data as TResult
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ALL }),
  })
}

export function useSaveTreaty() {
  return useWrite<{ id: string | null; draft: TreatyDraft }, { id: string }>(
    'save_reinsurance_treaty',
    ({ id, draft }) => {
      const p = savePayload(draft)
      return { p_id: id, p_terms: p.terms, p_participants: p.participants, p_layers: p.layers }
    },
  )
}
export function useActivateTreaty() {
  return useWrite<{ id: string; reference: string }>('activate_reinsurance_treaty', (v) => ({
    p_id: v.id,
    p_reference: v.reference,
  }))
}
export function useEndTreaty() {
  return useWrite<{ id: string; on: string | null; reason: string }>(
    'end_reinsurance_treaty',
    (v) => ({
      p_id: v.id,
      p_on: v.on,
      p_reason: v.reason,
    }),
  )
}
export function useAddAcceptance() {
  return useWrite<{
    treatyId: string
    entityId: string
    amount: number
    currency: string
    from: string
    to: string
    reference: string
    note: string
  }>('add_reinsurance_acceptance', (v) => ({
    p_treaty_id: v.treatyId,
    p_entity_id: v.entityId,
    p_max_liability: v.amount,
    p_currency: v.currency,
    p_valid_from: v.from,
    p_valid_to: v.to,
    p_reference: v.reference,
    p_note: v.note || null,
  }))
}
export function useEndAcceptance() {
  return useWrite<{ id: string; reason: string }>('end_reinsurance_acceptance', (v) => ({
    p_id: v.id,
    p_reason: v.reason,
  }))
}
