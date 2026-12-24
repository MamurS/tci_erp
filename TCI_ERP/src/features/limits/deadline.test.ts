import { describe, expect, it } from 'vitest'

import MIGRATION from '../../../supabase/migrations/0105_limit_decision_deadline.sql?raw'
import { byDeadline, deadlineOn, LIMIT_DECISION_DAYS } from './deadline'

describe('the deadline of a limit request (0105)', () => {
  it('reads a date against a day', () => {
    expect(deadlineOn('2026-12-24', '2026-12-26')).toEqual({ state: 'overdue', days: 2 })
    expect(deadlineOn('2026-12-24', '2026-12-24')).toEqual({ state: 'today', days: 0 })
    expect(deadlineOn('2027-01-04', '2026-12-31')).toEqual({ state: 'ahead', days: 4 })
    expect(deadlineOn(null, '2026-12-31')).toBeNull()
    expect(deadlineOn(undefined, '2026-12-31')).toBeNull()
  })

  it('puts the earliest first and the undated last', () => {
    const rows = [{ decision_due_on: null }, { decision_due_on: '2027-01-05' }, {}, { decision_due_on: '2026-12-29' }]
    expect(rows.sort(byDeadline).map((r) => r.decision_due_on ?? '-')).toEqual(['2026-12-29', '2027-01-05', '-', '-'])
  })

  it('mirrors the setting', () => {
    const { min, max } = LIMIT_DECISION_DAYS
    expect(MIGRATION).toContain(`limit_decision_days integer not null default ${LIMIT_DECISION_DAYS.default}`)
    expect(MIGRATION).toContain(`check (limit_decision_days between ${min} and ${max})`)
    expect(MIGRATION).toContain(`p_days not between ${min} and ${max}`)
  })
})
