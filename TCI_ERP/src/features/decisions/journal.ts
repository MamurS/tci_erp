/**
 * The company's decisions in one list, newest first (owner, 2026-12-31):
 * ratings, limits and ADTs with who decided and in what words — pure module.
 * A grade that came through a proposal is one entry, not two.
 */

import type { AdtHistoryRow } from '../limits/adt'
import type { CreditLimitDecision, DecisionCondition } from '../limits/types'
import type { AssessmentRow } from '../entities/rating/assessmentsApi'
import { outcomeGrade } from '../entities/rating/proposals'
import type { ProposalHistoryItem } from '../entities/rating/proposals'

export const JOURNAL_KINDS = ['rating', 'limit', 'adt'] as const
export type JournalKind = (typeof JOURNAL_KINDS)[number]

export interface JournalRemark {
  /** Known by id (limits, ratings) or already by name (proposals, ADT). */
  userId?: string | null
  name?: string | null
  text: string
}

interface Entry {
  id: string
  at: string
  /** Still in force, where that can be said. */
  current: boolean
  by: { userId?: string | null; name?: string | null; system?: boolean }
  remarks: JournalRemark[]
}

export type JournalEntry = Entry &
  (
    | {
        kind: 'rating'
        grade: string
        number: number | null
        /** engine — calculated and not confirmed by anyone. */
        how: 'engine' | 'confirmed' | 'manual' | ProposalHistoryItem['status']
      }
    | {
        kind: 'limit'
        outcome: CreditLimitDecision['outcome']
        amount: number | null
        currency: string
        stage: string | null
        validUntil: string | null
        policyId: string | null
        policy: string | null
        requestId: string
        conditions: string[]
      }
    | { kind: 'adt'; amount: number; currency: string; status: AdtHistoryRow['status']; used: number; total: number }
  )

export type JournalLimit = CreditLimitDecision & {
  stage?: string | null
  decision_conditions?: Pick<DecisionCondition, 'description'>[]
  credit_limit_requests: {
    policy_id: string | null
    policies?: { policy_number: string } | null
    insurance_requests?: { request_number: string } | null
  }
}

const said = (remarks: (Omit<JournalRemark, 'text'> & { text: string | null | undefined })[]): JournalRemark[] =>
  remarks.flatMap((r) => (r.text?.trim() ? [{ ...r, text: r.text.trim() }] : []))

export function journal(input: {
  assessments: readonly AssessmentRow[]
  proposals: readonly ProposalHistoryItem[]
  limits: readonly JournalLimit[]
  adts: readonly AdtHistoryRow[]
  today: string
}): JournalEntry[] {
  const out: JournalEntry[] = []
  const newest = [...input.assessments].sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
  const told = new Set<string>()
  for (const a of input.assessments) {
    const p = input.proposals.find((x) => x.result_assessment_id === a.id) ?? null
    if (p) told.add(p.step_id ?? p.proposal_id)
    out.push({
      kind: 'rating',
      id: `rating-${a.id}`,
      at: a.confirmed_at ?? a.created_at,
      current: a.id === newest?.id,
      grade: a.rating_grade,
      number: a.grade_number == null ? null : Number(a.grade_number),
      how: a.source === 'manual' ? 'manual' : a.confirmed_at ? 'confirmed' : 'engine',
      by: p ? { name: p.resolved_by_name ?? p.proposed_by_name } : { userId: a.confirmed_by ?? a.created_by },
      remarks: p
        ? said([
            { name: p.proposed_by_name, text: p.reason },
            { name: p.resolved_by_name, text: p.comment },
          ])
        : said([
            { userId: a.created_by, text: a.manual_reason },
            { userId: a.confirmed_by, text: a.confirmation_comment },
          ]),
    })
  }
  for (const p of input.proposals) {
    if (told.has(p.step_id ?? p.proposal_id)) continue
    out.push({
      kind: 'rating',
      id: `proposal-${p.step_id ?? p.proposal_id}`,
      at: p.resolved_at,
      current: false,
      grade: outcomeGrade(p) ?? p.grade,
      number: null,
      how: p.status,
      by: { name: p.resolved_by_name ?? p.proposed_by_name },
      remarks: said([
        { name: p.proposed_by_name, text: p.reason },
        { name: p.resolved_by_name, text: p.comment },
      ]),
    })
  }
  for (const d of input.limits) {
    const r = d.credit_limit_requests
    out.push({
      kind: 'limit',
      id: `limit-${d.id}`,
      at: d.decided_at,
      // A refusal or a revocation stands too, but there is nothing in force.
      current: (d.outcome === 'approved' || d.outcome === 'partial') && d.lifecycle === 'effective' && (d.valid_until === null || d.valid_until >= input.today),
      outcome: d.outcome,
      amount: d.approved_amount === null || Number(d.approved_amount) === 0 ? null : Number(d.approved_amount),
      currency: d.currency_code,
      stage: d.stage ?? null,
      validUntil: d.valid_until,
      policyId: r.policy_id,
      policy: r.policies?.policy_number ?? r.insurance_requests?.request_number ?? null,
      requestId: d.request_id,
      conditions: (d.decision_conditions ?? []).map((c) => c.description),
      by: { userId: d.decided_by, system: d.decided_by === null },
      remarks: said([{ userId: d.decided_by, text: d.comment }]),
    })
  }
  for (const h of input.adts) {
    out.push({
      kind: 'adt',
      id: `adt-${h.id}`,
      at: h.set_at,
      current: h.status === 'active' || h.status === 'suspended',
      amount: Number(h.max_amount),
      currency: h.currency,
      status: h.status,
      used: h.used,
      total: h.total,
      by: { name: h.set_by_name },
      remarks: said([{ name: h.set_by_name, text: h.comment }]),
    })
  }
  return out.sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id))
}
