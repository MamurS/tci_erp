/** Data access for reinsurance (0109): the views read, the functions write. */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { useAuth } from '../../auth/AuthContext'
import { actsAs } from '../../lib/roleGrouping'
import { tci } from '../../lib/supabase'
import type { Account, AccountDue, AccountLine, ReinsurerPayment } from './accounts'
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
  const { roles } = useAuth()
  return actsAs(roles, ...REINSURANCE_READERS)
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

// ---------------------------------------------------------------------------
// Technical accounts (0113)
// ---------------------------------------------------------------------------

const LINE_KEYS = ['to_date', 'previous', 'amount', 'rate', 'amount_treaty'] as const

export function useAccounts() {
  const reader = useReader()
  return useQuery({
    queryKey: [...ALL, 'accounts'],
    enabled: reader,
    queryFn: async (): Promise<Account[]> => {
      const { data, error } = await tci()
        .from('v_reinsurance_accounts')
        .select('*')
        .order('issued_at', { ascending: false })
      if (error) throw error
      return ((data ?? []) as unknown as Account[]).map((r) => ({
        ...numeric(r, [
          'premium',
          'commission',
          'claims_paid',
          'recoveries',
          'other',
          'balance',
          'paid',
          'outstanding',
        ]),
        shares: r.shares.map((s) => numeric(s, ['share_pct', 'balance', 'paid', 'outstanding'])),
      }))
    },
  })
}

export function useAccountsDue() {
  const reader = useReader()
  return useQuery({
    queryKey: [...ALL, 'accounts-due'],
    enabled: reader,
    queryFn: async (): Promise<AccountDue[]> => {
      const { data, error } = await tci()
        .from('v_reinsurance_accounts_due')
        .select('*')
        .order('period_to')
      if (error) throw error
      return (data ?? []) as unknown as AccountDue[]
    },
  })
}

export function useAccountLines(accountId: string) {
  return useQuery({
    queryKey: [...ALL, 'account-lines', accountId],
    queryFn: async (): Promise<(AccountLine & { id: string })[]> => {
      const { data, error } = await tci()
        .from('v_reinsurance_account_lines')
        .select('*')
        .eq('account_id', accountId)
      if (error) throw error
      return ((data ?? []) as unknown as (AccountLine & { id: string })[]).map((r) =>
        numeric(r, LINE_KEYS),
      )
    },
  })
}

export function useReinsurerPayments(accountId: string) {
  return useQuery({
    queryKey: [...ALL, 'payments', accountId],
    queryFn: async (): Promise<ReinsurerPayment[]> => {
      const { data, error } = await tci()
        .from('v_reinsurance_payments')
        .select('*')
        .eq('account_id', accountId)
        .order('created_at', { ascending: false })
      if (error) throw error
      return ((data ?? []) as unknown as ReinsurerPayment[]).map((r) => numeric(r, ['amount']))
    },
  })
}

/** The period the next account covers, and its lines up to the day chosen. */
export function useNextPeriod(treatyId: string) {
  return useQuery({
    queryKey: [...ALL, 'next-period', treatyId],
    queryFn: async (): Promise<{ period_from: string; period_to: string } | null> => {
      const { data, error } = await tci().rpc('reinsurance_next_period', { p_treaty_id: treatyId })
      if (error) throw error
      return ((data ?? []) as { period_from: string; period_to: string }[])[0] ?? null
    },
  })
}
export function useAccountPreview(treatyId: string, to: string) {
  return useQuery({
    queryKey: [...ALL, 'account-preview', treatyId, to],
    enabled: to !== '',
    placeholderData: (previous) => previous,
    queryFn: async (): Promise<AccountLine[]> => {
      const { data, error } = await tci().rpc('reinsurance_account_items', {
        p_treaty_id: treatyId,
        p_to: to,
      })
      if (error) throw error
      return ((data ?? []) as AccountLine[]).map((r) => numeric(r, LINE_KEYS))
    },
  })
}

export function useIssueAccount() {
  return useWrite<
    {
      treatyId: string
      to: string
      dueOn: string
      other: { description: string; amount: number }[]
      note: string
    },
    string
  >('issue_reinsurance_account', (v) => ({
    p_treaty_id: v.treatyId,
    p_to: v.to,
    p_due_on: v.dueOn,
    p_other: v.other,
    p_note: v.note || null,
  }))
}
export function useCancelAccount() {
  return useWrite<{ id: string; reason: string }>('cancel_reinsurance_account', (v) => ({
    p_id: v.id,
    p_reason: v.reason,
  }))
}
export function useRecordPayment() {
  return useWrite<{
    accountId: string
    entityId: string
    amount: number
    paidOn: string
    reference: string
  }>('record_reinsurance_payment', (v) => ({
    p_account_id: v.accountId,
    p_entity_id: v.entityId,
    p_amount: v.amount,
    p_paid_on: v.paidOn,
    p_reference: v.reference,
  }))
}
export function useReversePayment() {
  return useWrite<{ id: string; reason: string }>('reverse_reinsurance_payment', (v) => ({
    p_id: v.id,
    p_reason: v.reason,
  }))
}
