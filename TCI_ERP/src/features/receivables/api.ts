/** Data access for premium receivables (0124): views read, functions write. */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { tci } from '../../lib/supabase'
import { validPeriod } from './movements'
import type { Movement } from './movements'
import type {
  AdditionalPremium,
  Bill,
  Channel,
  Followup,
  Statement,
  StatementFigures,
  ToReturn,
} from './model'

const ALL = ['receivables'] as const
const PORTAL = ['portal', 'premium-statements'] as const

/** Numerics arrive as numbers or strings, depending on their size. */
function numeric<T extends object>(row: T, keys: readonly (keyof T)[]): T {
  const out = { ...row }
  for (const k of keys)
    if (out[k] !== null && out[k] !== undefined) out[k] = Number(out[k]) as T[keyof T]
  return out
}

function useRows<T extends object>(
  view: string,
  key: string,
  numbers: readonly (keyof T)[],
  order: string,
  ascending = true,
) {
  return useQuery({
    queryKey: [...ALL, key],
    queryFn: async (): Promise<T[]> => {
      const { data, error } = await tci().from(view).select('*').order(order, { ascending })
      if (error) throw error
      return ((data ?? []) as unknown as T[]).map((r) => numeric<T>(r, numbers))
    },
  })
}

export const useBills = () =>
  useRows<Bill>(
    'v_premium_receivables',
    'bills',
    ['amount', 'paid_amount', 'outstanding', 'rate_uzs'],
    'due_date',
  )
export const useAdditionalPremium = () =>
  useRows<AdditionalPremium>(
    'v_additional_premium',
    'additional',
    ['minimum_premium', 'earned_premium', 'due_total', 'billed_total', 'unbilled', 'rate_uzs'],
    'policy_number',
  )
export const useToReturn = () =>
  useRows<ToReturn>('v_premium_to_return', 'to-return', ['credit', 'rate_uzs'], 'policy_number')

/** The movements of a period (0129). PostgREST answers 1000 rows at a time. */
export function useMovements(from: string, to: string) {
  return useQuery({
    queryKey: [...ALL, 'movements', from, to],
    enabled: validPeriod(from, to),
    queryFn: async (): Promise<Movement[]> => {
      const out: Movement[] = []
      for (let at = 0; ; at += 1000) {
        const { data, error } = await tci()
          .rpc('accounting_movements', { p_from: from, p_to: to })
          .range(at, at + 999)
        if (error) throw error
        const rows = (data ?? []) as Movement[]
        out.push(...rows.map((r) => numeric<Movement>(r, ['amount', 'rate_uzs', 'amount_uzs'])))
        if (rows.length < 1000) return out
      }
    },
  })
}

/** Newest first. */
export const useFollowups = () =>
  useRows<Followup>('premium_followups', 'followups', [], 'created_at', false)

function figuresOf(raw: StatementFigures): StatementFigures {
  return {
    ...numeric(raw, ['opening', 'debit', 'credit', 'closing']),
    lines: raw.lines.map((l) => numeric(l, ['debit', 'credit'])),
  }
}

function statementOf(raw: Statement): Statement {
  return {
    ...numeric(raw, ['closing_balance', 'their_balance']),
    figures: figuresOf(raw.figures),
  }
}

async function readStatements(view: string): Promise<Statement[]> {
  const { data, error } = await tci()
    .from(view)
    .select('*')
    .order('issued_at', { ascending: false })
  if (error) throw error
  return ((data ?? []) as unknown as Statement[]).map(statementOf)
}

/** `client`: the portal's own view, which leaves out the cancelled ones. */
export function useStatements(client = false) {
  return useQuery({
    queryKey: client ? PORTAL : [...ALL, 'statements'],
    queryFn: () => readStatements(client ? 'v_client_premium_statements' : 'v_premium_statements'),
  })
}

export function useStatementPreview(entityId: string, currency: string, from: string, to: string) {
  return useQuery({
    queryKey: [...ALL, 'preview', entityId, currency, from, to],
    enabled: !!entityId && !!currency && !!from && !!to && from <= to,
    queryFn: async (): Promise<StatementFigures> => {
      const { data, error } = await tci().rpc('premium_statement_preview', {
        p_entity_id: entityId,
        p_currency: currency,
        p_from: from,
        p_to: to,
      })
      if (error) throw error
      return figuresOf(data as unknown as StatementFigures)
    },
  })
}

/** Every write changes what is owed, the policy's own premium and the Agenda. */
function useWrite<I, R = unknown>(fn: string, args: (input: I) => Record<string, unknown>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: I): Promise<R> => {
      const { data, error } = await tci().rpc(fn, args(input))
      if (error) throw error
      return data as R
    },
    onSettled: () => {
      for (const queryKey of [ALL, PORTAL, ['premium'], ['agenda', 'tasks'], ['portal', 'notices']])
        void qc.invalidateQueries({ queryKey })
    },
  })
}

export const useBillAdditional = () =>
  useWrite<{ policyId: string; invoice: string; dueOn: string; on: string; note: string }>(
    'bill_additional_premium',
    (i) => ({
      p_policy_id: i.policyId,
      p_invoice_number: i.invoice,
      p_due_on: i.dueOn,
      p_invoice_date: i.on,
      p_note: i.note || null,
    }),
  )
export const useCancelBill = () =>
  useWrite<{ id: string; reason: string }>('cancel_premium_instalment', (i) => ({
    p_instalment_id: i.id,
    p_reason: i.reason,
  }))
export const useRecordRefund = () =>
  useWrite<{ policyId: string; amount: number; on: string; reference: string; note: string }>(
    'record_premium_refund',
    (i) => ({
      p_policy_id: i.policyId,
      p_amount: i.amount,
      p_paid_on: i.on,
      p_reference: i.reference,
      p_note: i.note || null,
    }),
  )
export const useRecordFollowup = () =>
  useWrite<{
    entityId: string
    channel: Channel
    note: string
    promisedOn: string
    contactedOn: string
  }>('record_premium_followup', (i) => ({
    p_entity_id: i.entityId,
    p_channel: i.channel,
    p_note: i.note,
    p_promised_on: i.promisedOn || null,
    p_contacted_on: i.contactedOn,
  }))
export const useIssueStatement = () =>
  useWrite<{ entityId: string; currency: string; from: string; to: string; note: string }, string>(
    'issue_premium_statement',
    (i) => ({
      p_entity_id: i.entityId,
      p_currency: i.currency,
      p_from: i.from,
      p_to: i.to,
      p_note: i.note || null,
    }),
  )
export const useCancelStatement = () =>
  useWrite<{ id: string; reason: string }>('cancel_premium_statement', (i) => ({
    p_id: i.id,
    p_reason: i.reason,
  }))
/** The policyholder in the portal, or their answer on paper typed by staff. */
export const useAnswerStatement = (client: boolean) =>
  useWrite<{ id: string; agreed: boolean; balance: number | null; comment: string }>(
    client ? 'client_answer_premium_statement' : 'record_premium_statement_answer',
    (i) => ({
      p_id: i.id,
      p_agreed: i.agreed,
      p_balance: i.balance,
      p_comment: i.comment || null,
    }),
  )
