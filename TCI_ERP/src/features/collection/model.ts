/** Collecting a debt (0142): the shapes, the lists the database checks, what
 * asks for attention and how the repayment plan is paid. */

import type { UserRole } from '../../lib/roles'
import { actsAs } from '../../lib/roleGrouping'

export const STAGES = ['amicable', 'legal', 'enforcement', 'insolvency'] as const
export type CollectionStage = (typeof STAGES)[number]
export const CONDUCTORS = ['insurer', 'agent', 'policyholder'] as const
export type Conductor = (typeof CONDUCTORS)[number]
export const OUTCOMES = ['paid', 'settled', 'uncollectable', 'stopped'] as const
export type CollectionOutcome = (typeof OUTCOMES)[number]
export const COST_KINDS = ['court_fee', 'lawyer', 'agent', 'enforcement', 'other'] as const
export type CostKind = (typeof COST_KINDS)[number]

/** What a person records; the case writes the rest of the journal itself. */
export const STEP_KINDS = [
  'letter',
  'call',
  'meeting',
  'promise',
  'demand',
  'lawsuit',
  'hearing',
  'judgment',
  'enforcement',
  'insolvency',
  'debtor_paid',
  'note',
] as const
export type StepKind = (typeof STEP_KINDS)[number]
export const CASE_EVENTS = [
  'opened',
  'stage',
  'conduct',
  'limitation',
  'claim',
  'plan',
  'plan_ended',
  'closed',
  'reopened',
] as const
export type CaseEvent = (typeof CASE_EVENTS)[number]

export interface CollectionCase {
  id: string
  case_number: string
  policy_id: string
  policy_number: string
  policyholder_id: string
  policyholder_name: string
  entity_id: string
  debtor_name: string
  debtor_country: string
  overdue_notification_id: string | null
  claim_id: string | null
  claim_number: string | null
  currency_code: string
  stage: CollectionStage
  conducted_by: Conductor
  agent_entity_id: string | null
  agent_name: string | null
  agent_terms: string | null
  first_due_on: string
  limitation_on: string
  next_action: string | null
  next_on: string | null
  court_reference: string | null
  opened_at: string
  outcome: CollectionOutcome | null
  close_note: string | null
  closed_at: string | null
  debt: number
  collected: number
  remaining: number
  costs: number
  costs_open: number
  last_step_on: string | null
  plan_id: string | null
  plan_agreed_on: string | null
  plan_total: number | null
  plan_paid: number | null
  plan_missed: number | null
  plan_next_on: string | null
  plan_next_amount: number | null
  rate_uzs: number | null
}

export interface CollectionStep {
  id: string
  kind: StepKind | CaseEvent
  happened_on: string
  note: string | null
  amount: number | null
  shared: boolean
  detail: Record<string, unknown>
  created_at: string
}

export interface CollectionCost {
  id: string
  kind: CostKind
  amount: number
  currency_code: string
  case_amount: number
  paid_on: string
  reference: string
  note: string | null
  reverses_id: string | null
}

export interface PlanPayment {
  sequence: number
  due_on: string
  amount: number
}

export const mayCollect = (roles: readonly UserRole[]) => actsAs(roles, 'claims')

/** Days before the limitation date, and days of silence, that ask for a step;
 * as tci.refresh_collection_tasks. */
export const COLLECTION_RULES = { limitationDays: 90, silentDays: 30 } as const

const dayMs = 86_400_000
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / dayMs)

export const ATTENTION = ['limitation', 'plan', 'late', 'silent'] as const
export type Attention = (typeof ATTENTION)[number]

/** Why an open case asks for a step today, weightiest first. */
export function attentionOf(c: CollectionCase, today: string): Attention[] {
  if (c.closed_at) return []
  const found: Attention[] = []
  if (c.stage === 'amicable' && c.remaining > 0 && daysBetween(today, c.limitation_on) <= COLLECTION_RULES.limitationDays)
    found.push('limitation')
  if ((c.plan_missed ?? 0) > 0) found.push('plan')
  if (c.next_on !== null && c.next_on <= today) found.push('late')
  if (c.next_on === null && c.last_step_on !== null && daysBetween(c.last_step_on, today) > COLLECTION_RULES.silentDays)
    found.push('silent')
  return found
}

/** Cases that ask for a step, then by the day of the next one; the larger
 * debt first where nothing is planned. */
export function casesToWork(rows: readonly CollectionCase[], today: string): CollectionCase[] {
  const rank = (c: CollectionCase) => {
    const first = attentionOf(c, today)[0]
    return first ? ATTENTION.indexOf(first) : ATTENTION.length
  }
  const uzs = (c: CollectionCase) => c.remaining * (c.rate_uzs ?? 0)
  return rows
    .filter((c) => !c.closed_at)
    .sort(
      (a, b) =>
        rank(a) - rank(b) || (a.next_on ?? '9999').localeCompare(b.next_on ?? '9999') || uzs(b) - uzs(a),
    )
}

/** The stage a step usually leads to; the person decides. */
export function stageAfter(kind: StepKind, stage: CollectionStage): CollectionStage {
  if (kind === 'lawsuit' || kind === 'hearing' || kind === 'judgment') return stage === 'amicable' ? 'legal' : stage
  if (kind === 'enforcement' || kind === 'insolvency') return kind
  return stage
}

/** Steps with a number of their own: a court's, a bailiff's, a letter's. */
export const takesReference = (kind: StepKind) =>
  ['lawsuit', 'hearing', 'judgment', 'enforcement', 'insolvency'].includes(kind)

/** The plan filled by what came in since it was agreed, oldest first. */
export function planRows(payments: readonly PlanPayment[], paid: number, today: string) {
  let left = paid
  return [...payments]
    .sort((a, b) => a.sequence - b.sequence)
    .map((p) => {
      const covered = Math.min(p.amount, Math.max(left, 0))
      left -= covered
      const open = Math.round((p.amount - covered) * 100) / 100
      const state = open <= 0 ? 'paid' : p.due_on < today ? 'missed' : covered > 0 ? 'part' : 'due'
      return { ...p, open, state: state as 'paid' | 'missed' | 'part' | 'due' }
    })
}

/** The same day `n` months later, the last day of a shorter month. */
export function monthsLater(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate()
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10)
}

/** Equal monthly payments; the last takes the rounding. */
export function equalPayments(total: number, count: number, first: string): { due_on: string; amount: number }[] {
  if (!(total > 0) || !(count >= 1) || !first) return []
  const cents = Math.round(total * 100)
  const each = Math.floor(cents / count)
  return Array.from({ length: count }, (_, i) => ({
    due_on: monthsLater(first, i),
    amount: (i === count - 1 ? cents - each * (count - 1) : each) / 100,
  }))
}

/** Costs newest first, each with whether it was reversed. */
export function costRows(costs: readonly CollectionCost[]) {
  const reversed = new Set(costs.map((c) => c.reverses_id).filter(Boolean))
  return costs.map((c) => ({ ...c, reversal: c.reverses_id !== null, reversed: reversed.has(c.id) }))
}

/** A claim we collect on, as tci.open_collection. */
export const collectable = (status: string) => !['draft', 'withdrawn', 'declined'].includes(status)
