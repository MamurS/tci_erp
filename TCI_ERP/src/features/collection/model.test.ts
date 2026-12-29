import { describe, expect, it } from 'vitest'

import M142 from '../../../supabase/migrations/0142_collections.sql?raw'
import {
  CASE_EVENTS,
  COLLECTION_RULES,
  CONDUCTORS,
  COST_KINDS,
  OUTCOMES,
  STAGES,
  STEP_KINDS,
  attentionOf,
  casesToWork,
  collectable,
  costRows,
  equalPayments,
  mayCollect,
  monthsLater,
  planRows,
  stageAfter,
  takesReference,
} from './model'
import type { CollectionCase, CollectionCost } from './model'

const flat = M142.replace(/\s+/g, ' ')
const list = (keys: readonly string[]) => keys.map((k) => `'${k}'`).join(', ')

describe('the lists the database checks', () => {
  it('stages, conductors, outcomes, costs and steps', () => {
    expect(flat).toContain(`check (stage in (${list(STAGES)}))`)
    expect(flat).toContain(`check (conducted_by in (${list(CONDUCTORS)}))`)
    expect(flat).toContain(`check (outcome in (${list(OUTCOMES)}))`)
    expect(flat).toContain(`check (kind in (${list(COST_KINDS)}))`)
    expect(flat).toContain(`check (kind in (${list([...STEP_KINDS, ...CASE_EVENTS])}))`)
    expect(flat).toContain(`p_kind not in (${list(STEP_KINDS)})`)
  })

  it('the days that ask for a step, and the claims we collect on', () => {
    expect(M142).toContain(`v.limitation_on <= v_day + ${COLLECTION_RULES.limitationDays}`)
    expect(M142).toContain(`v.last_step_on < v_day - ${COLLECTION_RULES.silentDays}`)
    expect(M142).toContain("if v_claim.status in ('draft', 'withdrawn', 'declined') then")
    expect(['draft', 'withdrawn', 'declined', 'paid'].map(collectable)).toEqual([false, false, false, true])
  })

  it('only the claims desk writes', () => {
    expect(mayCollect(['claims'])).toBe(true)
    expect(mayCollect(['admin'])).toBe(false)
    expect(mayCollect(['sales'])).toBe(false)
  })
})

const today = '2026-06-30'
const row = (over: Partial<CollectionCase>) =>
  ({
    id: 'x', stage: 'amicable', remaining: 100, limitation_on: '2029-01-01', next_on: '2026-07-10', last_step_on: '2026-06-20',
    plan_missed: null, closed_at: null, rate_uzs: 1, ...over,
  }) as CollectionCase

describe('what asks for a step', () => {
  it('names each reason', () => {
    expect(attentionOf(row({}), today)).toEqual([])
    expect(attentionOf(row({ limitation_on: '2026-09-28' }), today)).toEqual(['limitation'])
    expect(attentionOf(row({ limitation_on: '2026-09-29' }), today)).toEqual([])
    // once in court the period no longer runs
    expect(attentionOf(row({ limitation_on: '2026-07-01', stage: 'legal' }), today)).toEqual([])
    expect(attentionOf(row({ plan_missed: 5, next_on: today }), today)).toEqual(['plan', 'late'])
    expect(attentionOf(row({ next_on: null, last_step_on: '2026-05-30' }), today)).toEqual(['silent'])
    expect(attentionOf(row({ next_on: null, last_step_on: '2026-05-31' }), today)).toEqual([])
    expect(attentionOf(row({ plan_missed: 5, closed_at: today }), today)).toEqual([])
  })

  it('puts them first, then the nearest step, and leaves closed cases out', () => {
    const rows = [
      row({ id: 'far', next_on: '2026-09-01' }),
      row({ id: 'near' }),
      row({ id: 'late', next_on: '2026-06-01' }),
      row({ id: 'limit', limitation_on: '2026-07-01' }),
      row({ id: 'closed', closed_at: today }),
    ]
    expect(casesToWork(rows, today).map((c) => c.id)).toEqual(['limit', 'late', 'near', 'far'])
  })
})

describe('the plan', () => {
  it('is paid oldest first', () => {
    const p = [
      { sequence: 1, due_on: '2026-05-01', amount: 100 },
      { sequence: 2, due_on: '2026-06-01', amount: 100 },
      { sequence: 3, due_on: '2026-07-01', amount: 100 },
    ]
    expect(planRows(p, 150, today).map((r) => [r.state, r.open])).toEqual([['paid', 0], ['missed', 50], ['due', 100]])
    expect(planRows(p, 250, today)[2]).toMatchObject({ state: 'part', open: 50 })
  })

  it('splits a total into equal months, the last with the rounding', () => {
    expect(equalPayments(100, 3, '2026-01-31')).toEqual([
      { due_on: '2026-01-31', amount: 33.33 },
      { due_on: '2026-02-28', amount: 33.33 },
      { due_on: '2026-03-31', amount: 33.34 },
    ])
    expect(equalPayments(100, 0, '2026-01-31')).toEqual([])
    expect(monthsLater('2026-12-15', 1)).toBe('2027-01-15')
  })
})

it('a step suggests its stage and never goes back out of court by itself', () => {
  expect(stageAfter('lawsuit', 'amicable')).toBe('legal')
  expect(stageAfter('hearing', 'enforcement')).toBe('enforcement')
  expect(stageAfter('insolvency', 'legal')).toBe('insolvency')
  expect(stageAfter('call', 'legal')).toBe('legal')
  expect([takesReference('judgment'), takesReference('call')]).toEqual([true, false])
})

it('marks a reversed cost and its reversal', () => {
  const costs = [{ id: 'b', reverses_id: 'a' }, { id: 'a', reverses_id: null }] as CollectionCost[]
  expect(costRows(costs).map((c) => [c.reversal, c.reversed])).toEqual([[true, false], [false, true]])
})
