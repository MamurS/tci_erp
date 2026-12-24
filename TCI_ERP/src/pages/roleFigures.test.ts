import { describe, expect, it } from 'vitest'

import type { QueueRow } from '../features/limits/workbench/types'
import type { PolicyPortfolioRow } from '../features/portfolio/aggregate'
import { creditQueueFigures, dataFigures, policyBookFigures, submissionFigures } from './roleFigures'

const queue = (o: Partial<QueueRow>) =>
  ({ status: 'submitted', own_request: false, submitted_at: '2026-12-20T00:00:00Z', amount_uzs: '100', ...o }) as QueueRow

describe('creditQueueFigures', () => {
  it('counts what may be decided, not data gathering nor own requests', () => {
    const f = creditQueueFigures(
      [
        queue({ decision_due_on: '2026-12-22' }),
        queue({ status: 'escalated', submitted_at: '2026-12-10T00:00:00Z', amount_uzs: null, decision_due_on: '2026-12-23' }),
        queue({ status: 'information_gathering', submitted_at: '2026-01-01T00:00:00Z' }),
        queue({ own_request: true, submitted_at: '2026-01-01T00:00:00Z' }),
      ],
      '2026-12-23T00:00:00Z',
    )
    expect(f).toEqual({ waiting: 2, uzs: 100, missingRates: 1, late: 1, oldestDays: 13, gathering: 1 })
  })
  it('has no oldest request in an empty queue', () => {
    expect(creditQueueFigures([], '2026-12-23T00:00:00Z').oldestDays).toBeNull()
  })
})

describe('policyBookFigures', () => {
  it('looks 90 days ahead over the active book only', () => {
    const p = (o: Partial<PolicyPortfolioRow>) =>
      ({ status: 'active', days_to_expiry: 200, premium_overdue: null, ...o }) as PolicyPortfolioRow
    expect(
      policyBookFigures([
        p({ days_to_expiry: 90 }),
        p({ days_to_expiry: 91, premium_overdue: '5' }),
        p({ days_to_expiry: -1 }),
        p({ status: 'draft', days_to_expiry: 10 }),
      ]),
    ).toEqual({ active: 3, expiring: 1, premiumOverdue: 1 })
  })
})

it('submissions: who holds the live ones', () => {
  expect(
    submissionFigures([
      { status: 'draft' },
      { status: 'client_review' },
      { status: 'commercial_review' },
      { status: 'bound' },
    ]),
  ).toEqual({ live: 3, withSales: 1, withClient: 1 })
})

it('data desk: open requests, mine, and freshness by reason', () => {
  expect(
    dataFigures(
      [
        { status: 'new', assigned_to: null },
        { status: 'in_progress', assigned_to: 'me' },
        { status: 'created', assigned_to: 'me' },
      ],
      [{ reason: 'no_statements' }, { reason: 'stale_statements' }],
      'me',
    ),
  ).toEqual({ open: 2, mine: 1, noStatements: 1, stale: 1, registry: 0 })
  // An unassigned request is nobody's, even before the session is known.
  expect(dataFigures([{ status: 'new', assigned_to: null }], [], undefined).mine).toBe(0)
})
