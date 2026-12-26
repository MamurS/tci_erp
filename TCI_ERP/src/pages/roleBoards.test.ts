import { describe, expect, it } from 'vitest'

import type { QueueRow } from '../features/limits/workbench/types'
import type { CreditPortfolioRow, PolicyPortfolioRow } from '../features/portfolio/aggregate'
import {
  accountFigures,
  claimStages,
  claimsToWork,
  dataRequestsToWork,
  fxState,
  limitsToWatch,
  limitsWaitingForData,
  offersWaiting,
  overduesLongest,
  premiumPastDue,
  requestsToDecide,
  sectorsToReview,
  submissionStages,
  submissionsAt,
  usersByRole,
} from './roleBoards'

const request = (id: string, over: Partial<QueueRow> = {}) =>
  ({ request_id: id, status: 'submitted', own_request: false, submitted_at: '2026-12-01', decision_due_on: null, ...over }) as QueueRow

describe('credit underwriting', () => {
  it('lists what this person may decide, closest deadline first', () => {
    const rows = [
      request('undated'),
      request('later', { decision_due_on: '2026-12-29' }),
      request('sooner', { decision_due_on: '2026-12-25' }),
      request('mine', { own_request: true, decision_due_on: '2026-12-20' }),
      request('gathering', { status: 'information_gathering' }),
    ]
    expect(requestsToDecide(rows).map((r) => r.request_id)).toEqual(['sooner', 'later', 'undated'])
    expect(limitsWaitingForData(rows).map((r) => r.request_id)).toEqual(['gathering'])
  })

  it('names each limit once, under its weightiest reason', () => {
    const limit = (id: string, days: number | null, was: string, now: string) =>
      ({ decision_id: id, buyer_name: id, days_to_review: days, decision_band: was, current_band: now }) as CreditPortfolioRow
    const out = limitsToWatch([
      limit('soon', 10, 'B', 'B'),
      limit('worse and soon', 5, 'B', 'C'),
      limit('worse and overdue', -3, 'A', 'D'),
      limit('fine', 200, 'B', 'A'),
      limit('no date', null, 'B', 'B'),
    ])
    expect(out.map((w) => [w.row.decision_id, w.reason])).toEqual([
      ['worse and overdue', 'reviewOverdue'],
      ['worse and soon', 'worse'],
      ['soon', 'reviewSoon'],
    ])
  })
})

it('puts the analyst’s own sectors first and leaves the reviewed ones out', () => {
  const sector = (id: string, over: object = {}) => ({
    id, analyst_id: null as string | null, grade: 'B', stale: false, overdue: false, pending: false, buyers_with_limits: 0, ...over,
  })
  const rows = [
    sector('reviewed', { analyst_id: 'me' }),
    sector('busy', { overdue: true, buyers_with_limits: 9 }),
    sector('mine', { stale: true, analyst_id: 'me' }),
    sector('ungraded', { grade: null }),
  ]
  expect(sectorsToReview(rows, 'me').map((s) => s.id)).toEqual(['mine', 'busy', 'ungraded'])
  // nobody signed in never matches a sector with no analyst
  expect(sectorsToReview(rows, undefined)[0].id).toBe('busy')
})

describe('commercial underwriting and sales', () => {
  it('ranks overdue premium by its share, never across currencies', () => {
    const policy = (id: string, overdue: number, base: number, status = 'active') =>
      ({ policy_id: id, status, premium_overdue: overdue, premium_base: base }) as PolicyPortfolioRow
    const rows = [policy('uzs', 1_000_000, 100_000_000), policy('usd', 500, 1_000), policy('paid', 0, 10), policy('ended', 9, 10, 'expired')]
    expect(premiumPastDue(rows).map((p) => p.policy_id)).toEqual(['usd', 'uzs'])
  })

  it('shows the pipeline in its order, empty stages included, ended ones not', () => {
    const stages = submissionStages([{ status: 'client_review' }, { status: 'client_review' }, { status: 'bound' }])
    expect(stages.map((s) => s.key)).toEqual([
      'draft', 'submitted', 'entity_resolution', 'underwriting', 'commercial_review', 'sales_confirmation', 'client_review', 'accepted',
    ])
    expect(stages.find((s) => s.key === 'client_review')?.count).toBe(2)
  })

  it('lists the submissions of the given stages, untouched longest first', () => {
    const rows = [
      { id: 'new', status: 'submitted' as const, updated_at: '2026-12-20' },
      { id: 'old', status: 'sales_confirmation' as const, updated_at: '2026-12-01' },
      { id: 'client', status: 'client_review' as const, updated_at: '2026-11-01' },
    ]
    expect(submissionsAt(rows, ['submitted', 'sales_confirmation']).map((r) => r.id)).toEqual(['old', 'new'])
  })

  it('keeps the offers still open, soonest to expire first', () => {
    const offer = (effective_status: string, valid_until: string) => ({ effective_status, valid_until })
    expect(
      offersWaiting([offer('viewed', '2027-01-10'), offer('expired', '2026-12-01'), offer('accepted', '2026-11-01'), offer('draft', '2026-11-01')]).map(
        (o) => o.effective_status,
      ),
    ).toEqual(['expired', 'viewed'])
  })
})

describe('claims', () => {
  it('leaves out what the policyholder has to move', () => {
    const claim = (status: string, filed_at: string | null) => ({ status, filed_at }) as { status: 'submitted'; filed_at: string | null }
    expect(
      claimsToWork([claim('approved', '2026-12-10'), claim('info_requested', '2026-01-01'), claim('draft', null), claim('submitted', '2026-12-02')]).map(
        (c) => c.status as string,
      ),
    ).toEqual(['submitted', 'approved'])
    expect(claimStages([]).map((s) => s.key)).toEqual(['draft', 'submitted', 'under_assessment', 'info_requested', 'approved', 'partially_approved'])
  })

  it('puts the longest overdue account first', () => {
    const rows = [{ status: 'open', days_past_due: 10 }, { status: 'open', days_past_due: 90 }, { status: 'resolved', days_past_due: 200 }]
    expect(overduesLongest(rows).map((r) => r.days_past_due)).toEqual([90, 10])
  })
})

it('orders data requests: mine, nobody’s, colleagues’', () => {
  const r = (id: string, assigned_to: string | null, created_at: string, status = 'new') => ({ id, assigned_to, created_at, status })
  const rows = [r('theirs', 'x', '2026-01-01'), r('free', null, '2026-02-01'), r('mine', 'me', '2026-03-01'), r('mine older', 'me', '2026-02-01'), r('done', 'me', '2026-01-01', 'created')]
  expect(dataRequestsToWork(rows, 'me').map((x) => x.id)).toEqual(['mine older', 'mine', 'free', 'theirs'])
})

describe('administration', () => {
  it('judges exchange rates by the last check, and by their day without one', () => {
    expect(fxState(null, null, '2026-12-24')).toBe('missing')
    expect(fxState('2026-12-17', null, '2026-12-24')).toBe('stale')
    expect(fxState('2026-12-22', null, '2026-12-24')).toBe('current')
    // The New Year holidays: an old rate, checked this morning.
    expect(fxState('2026-12-30', '2027-01-09T01:17:00Z', '2027-01-09')).toBe('current')
    expect(fxState('2026-12-30', '2027-01-04T01:17:00Z', '2027-01-09')).toBe('stale')
  })

  it('counts accounts, disabled ones apart', () => {
    const users = [
      { user_id: '1', roles: ['admin'], disabled: false },
      { user_id: '2', roles: ['admin', 'sales'], disabled: false },
      { user_id: '3', roles: [], disabled: false },
      { user_id: '4', roles: ['admin'], disabled: true },
    ]
    const security = [
      { user_id: '1', mfa_factors: 1, locked: false },
      { user_id: '3', mfa_factors: 0, locked: true },
    ]
    expect(accountFigures(users, security)).toEqual({ active: 3, disabled: 1, noRole: 1, locked: 1, adminsNoMfa: 1 })
    expect(usersByRole(users, ['admin', 'sales'])).toEqual([{ key: 'admin', count: 2 }, { key: 'sales', count: 1 }])
  })
})
