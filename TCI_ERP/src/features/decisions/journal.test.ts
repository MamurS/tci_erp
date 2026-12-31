import { describe, expect, it } from 'vitest'

import type { AssessmentRow } from '../entities/rating/assessmentsApi'
import type { ProposalHistoryItem } from '../entities/rating/proposals'
import { journal } from './journal'
import type { JournalLimit } from './journal'

const assessment = (patch: Partial<AssessmentRow>) =>
  ({ id: 'a1', rating_grade: 'B2', grade_number: '5.0', source: 'engine', created_at: '2026-01-10T10:00:00Z', confirmed_at: null, created_by: 'u1', confirmed_by: null, manual_reason: null, confirmation_comment: null, ...patch }) as AssessmentRow
const proposal = (patch: Partial<ProposalHistoryItem>) =>
  ({ step_id: 's1', proposal_id: 'p1', status: 'approved', grade: 'C1', resolved_grade: null, reason: 'Slow payers', comment: 'Agreed', proposed_by_name: 'Ann', resolved_by_name: 'Bob', resolved_at: '2026-02-01T10:00:00Z', result_assessment_id: 'a2', ...patch }) as ProposalHistoryItem
const limit = (patch: Partial<JournalLimit>) =>
  ({ id: 'd1', request_id: 'r1', outcome: 'approved', approved_amount: 100, currency_code: 'USD', valid_until: null, lifecycle: 'effective', comment: ' Fine ', decided_by: 'u2', decided_at: '2026-03-01T10:00:00Z', decision_conditions: [{ description: 'Guarantee' }], credit_limit_requests: { policy_id: 'p', policies: { policy_number: 'TCI-1' } }, ...patch }) as JournalLimit
const all = { assessments: [], proposals: [], limits: [], adts: [], today: '2026-06-01' }

describe('the journal of decisions', () => {
  it('tells a grade that came through a proposal once, with both remarks', () => {
    const rows = journal({ ...all, assessments: [assessment({}), assessment({ id: 'a2', source: 'manual', rating_grade: 'C1', created_at: '2026-02-01T10:00:00Z' })], proposals: [proposal({})] })
    expect(rows.map((r) => r.id)).toEqual(['rating-a2', 'rating-a1'])
    expect(rows[0]).toMatchObject({ current: true, how: 'manual', by: { name: 'Bob' } })
    expect(rows[0].remarks.map((r) => [r.name, r.text])).toEqual([['Ann', 'Slow payers'], ['Bob', 'Agreed']])
  })

  it('keeps a returned or rejected proposal, which put nothing in force', () => {
    const rows = journal({ ...all, proposals: [proposal({ status: 'rejected', result_assessment_id: null })] })
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ kind: 'rating', how: 'rejected', current: false })
  })

  it('shows a revoked limit without an amount and never as in force', () => {
    expect(journal({ ...all, limits: [limit({ outcome: 'revoked', approved_amount: 0 })] })[0]).toMatchObject({ current: false, amount: null })
  })

  it('sorts limits among the ratings and knows what is in force', () => {
    const rows = journal({ ...all, assessments: [assessment({})], limits: [limit({}), limit({ id: 'd0', valid_until: '2026-05-01', decided_at: '2025-01-01T00:00:00Z', decided_by: null, comment: null })] })
    expect(rows.map((r) => r.id)).toEqual(['limit-d1', 'rating-a1', 'limit-d0'])
    expect(rows[0]).toMatchObject({ current: true, policy: 'TCI-1', conditions: ['Guarantee'], remarks: [{ text: 'Fine' }] })
    expect(rows[2]).toMatchObject({ current: false, by: { system: true }, remarks: [] })
  })
})
