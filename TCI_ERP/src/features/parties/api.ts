/** Data access for beneficiaries and brokers (0138): tables and views read,
 * functions write. */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { tci } from '../../lib/supabase'
import type { Broker, BrokerAccount, BrokerPayment, ClaimPayee, Commission, Payee } from './model'

const ALL = ['parties'] as const

interface Named {
  name: string
}

const PAYEE_COLUMNS =
  '*, party:legal_entities!policy_payees_entity_id_fkey(name), policy_payee_buyers(entity_id, buyer:legal_entities!policy_payee_buyers_entity_id_fkey(name))'
const BROKER_COLUMNS = '*, party:legal_entities!policy_brokers_entity_id_fkey(name)'

type PayeeRow = Omit<Payee, 'name' | 'buyers'> & {
  party?: Named | null
  policy_payee_buyers?: { entity_id: string; buyer?: Named | null }[]
}

const payeeOf = ({ party, policy_payee_buyers, ...row }: PayeeRow): Payee => ({
  ...row,
  name: party?.name ?? '',
  buyers: (policy_payee_buyers ?? [])
    .map((b) => ({ id: b.entity_id, name: b.buyer?.name ?? '' }))
    .sort((a, b) => a.name.localeCompare(b.name)),
})
const brokerOf = ({ party, ...row }: Omit<Broker, 'name'> & { party?: Named | null }): Broker => ({
  ...row,
  name: party?.name ?? '',
  commission_pct: Number(row.commission_pct),
})

export function usePayees(filter: { policyId: string } | { entityId: string }) {
  const [column, value] = 'policyId' in filter ? ['policy_id', filter.policyId] : ['entity_id', filter.entityId]
  return useQuery({
    queryKey: [...ALL, 'payees', column, value],
    queryFn: async (): Promise<Payee[]> => {
      const { data, error } = await tci().from('policy_payees').select(PAYEE_COLUMNS).eq(column, value)
      if (error) throw error
      return ((data ?? []) as unknown as PayeeRow[]).map(payeeOf)
    },
  })
}

export function useBrokers(filter: { policyId: string } | { requestId: string } | { entityId: string }) {
  const [column, value] =
    'policyId' in filter
      ? ['policy_id', filter.policyId]
      : 'requestId' in filter
        ? ['insurance_request_id', filter.requestId]
        : ['entity_id', filter.entityId]
  return useQuery({
    queryKey: [...ALL, 'brokers', column, value],
    queryFn: async (): Promise<Broker[]> => {
      const { data, error } = await tci().from('policy_brokers').select(BROKER_COLUMNS).eq(column, value)
      if (error) throw error
      return ((data ?? []) as unknown as (Omit<Broker, 'name'> & { party?: Named | null })[]).map(brokerOf)
    },
  })
}

export function useBrokerAccounts() {
  return useQuery({
    queryKey: [...ALL, 'accounts'],
    queryFn: async (): Promise<BrokerAccount[]> => {
      const { data, error } = await tci().from('v_broker_accounts').select('*').order('broker_name')
      if (error) throw error
      return ((data ?? []) as unknown as BrokerAccount[]).map((r) => ({
        ...r,
        premium: Number(r.premium),
        commission: Number(r.commission),
        paid: Number(r.paid),
        balance: Number(r.balance),
        policies: Number(r.policies),
        rate_uzs: r.rate_uzs === null ? null : Number(r.rate_uzs),
      }))
    },
  })
}

export function useCommissions(filter: { brokerId: string } | { policyId: string }) {
  const [column, value] = 'brokerId' in filter ? ['broker_id', filter.brokerId] : ['policy_id', filter.policyId]
  return useQuery({
    queryKey: [...ALL, 'commissions', column, value],
    queryFn: async (): Promise<Commission[]> => {
      const { data, error } = await tci()
        .from('v_broker_commissions')
        .select('*')
        .eq(column, value)
        .order('payment_date', { ascending: false })
      if (error) throw error
      return ((data ?? []) as unknown as Commission[]).map((r) => ({
        ...r,
        premium: Number(r.premium),
        commission_pct: Number(r.commission_pct),
        commission: Number(r.commission),
      }))
    },
  })
}

export function useBrokerPayments(brokerId: string) {
  return useQuery({
    queryKey: [...ALL, 'payments', brokerId],
    queryFn: async (): Promise<BrokerPayment[]> => {
      const { data, error } = await tci()
        .from('broker_payments')
        .select('*')
        .eq('entity_id', brokerId)
        .order('paid_on', { ascending: false })
      if (error) throw error
      return ((data ?? []) as unknown as BrokerPayment[]).map((r) => ({ ...r, amount: Number(r.amount) }))
    },
  })
}

/** Who a claim payment is due to on the day it is paid. */
export function useClaimPayee(claimId: string, day: string) {
  return useQuery({
    queryKey: [...ALL, 'claim-payee', claimId, day],
    enabled: day !== '',
    queryFn: async (): Promise<ClaimPayee | null> => {
      const { data, error } = await tci().rpc('claim_payee', { p_claim_id: claimId, p_day: day })
      if (error) throw error
      const row = data as ClaimPayee | null
      return row?.holder_id ? row : null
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
      Promise.all([
        qc.invalidateQueries({ queryKey: ALL }),
        qc.invalidateQueries({ queryKey: ['entities', 'roles'] }),
        qc.invalidateQueries({ queryKey: ['receivables', 'movements'] }),
      ]),
  })
}

export const useAddPayee = () =>
  useWrite((v: {
    policyId: string
    entityId: string
    buyers: string[]
    reference: string
    validFrom: string
    signedOn: string
    note: string
  }) =>
    tci().rpc('add_policy_payee', {
      p_policy_id: v.policyId,
      p_entity_id: v.entityId,
      p_buyers: v.buyers.length ? v.buyers : null,
      p_reference: v.reference,
      p_valid_from: v.validFrom,
      p_signed_on: v.signedOn || null,
      p_note: v.note || null,
    }),
  )

export const useEndPayee = () =>
  useWrite((v: { id: string; endedOn: string; reason: string }) =>
    tci().rpc('end_policy_payee', { p_payee_id: v.id, p_ended_on: v.endedOn, p_reason: v.reason }),
  )

export const useSetBroker = () =>
  useWrite((v: {
    policyId: string | null
    requestId: string | null
    /** null removes the broker. */
    entityId: string | null
    commissionPct: number | null
    agreement: string
    from: string
    reason: string
  }) =>
    tci().rpc('set_broker', {
      p_policy_id: v.policyId,
      p_request_id: v.requestId,
      p_entity_id: v.entityId,
      p_commission_pct: v.commissionPct,
      p_agreement: v.agreement || null,
      p_from: v.from || null,
      p_reason: v.reason || null,
    }),
  )

export const usePayBroker = () =>
  useWrite((v: { brokerId: string; currency: string; amount: number; paidOn: string; reference: string; note: string }) =>
    tci().rpc('record_broker_payment', {
      p_broker_id: v.brokerId,
      p_currency: v.currency,
      p_amount: v.amount,
      p_paid_on: v.paidOn,
      p_reference: v.reference,
      p_note: v.note || null,
    }),
  )

export const useReverseBrokerPayment = () =>
  useWrite((v: { id: string; note: string }) =>
    tci().rpc('reverse_broker_payment', { p_payment_id: v.id, p_note: v.note }),
  )
