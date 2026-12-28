import { describe, expect, it } from 'vitest'

import M134 from '../../../supabase/migrations/0134_own_initiative_limits.sql?raw'
import { limitChips, limitMove, OPEN_REQUEST, standings } from './setLimit'
import type { EffectiveLimit, LimitRequestStatus } from './types'

const policy = (id: string, over = {}) => ({ id, entity_id: 'holder', status: 'active', policy_number: id, ...over })
const limit = (policy_id: string, outcome: string) => ({ policy_id, entity_id: 'buyer', outcome }) as unknown as EffectiveLimit
const request = (policy_id: string, status: LimitRequestStatus) => ({ policy_id, entity_id: 'buyer', status })

describe('where a buyer stands on each policy', () => {
  it('active policies of others only; where something stands comes first', () => {
    const rows = standings(
      'buyer',
      [policy('A'), policy('B'), policy('C'), policy('D', { status: 'draft' }), policy('E', { entity_id: 'buyer' })],
      [limit('B', 'partial'), limit('C', 'revoked')],
      [request('A', 'decided')],
    )
    expect(rows.map((r) => r.policy.id)).toEqual(['B', 'C', 'A'])
    expect(rows[0].limit).not.toBeNull()
    expect(rows[1].limit).toBeNull()
    expect(rows[1].refused).not.toBeNull()
    expect(rows[2].open).toBeNull()
  })
  it('the statuses that hold the place are the ones the function looks for', () => {
    expect(M134).toContain(`and r.status in (${OPEN_REQUEST.map((s) => `'${s}'`).join(', ')});`)
  })
})

describe('what the amount does', () => {
  it('names the change', () => {
    expect([limitMove(null, 5), limitMove(5, 6), limitMove(5, 4), limitMove(5, 5)]).toEqual(['set', 'raise', 'lower', 'renew'])
  })
  it('offers no amount twice and never the limit itself', () => {
    expect(limitChips(100, 125).map((c) => c.amount)).toEqual([125, 50, 75, 150])
    expect(limitChips(100, 100).map((c) => c.amount)).toEqual([50, 75, 125, 150])
    expect(limitChips(null, null)).toEqual([])
  })
})

describe('contract with 0134', () => {
  it('beyond authority leaves nothing behind, and the exception is the credit stage only', () => {
    expect(M134).toContain("raise exception using errcode = 'TC134'")
    expect(M134).toContain("not (r.own_initiative and p_stream = ''credit'')")
  })
})
