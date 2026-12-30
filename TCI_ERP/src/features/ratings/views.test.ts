import { describe, expect, it } from 'vitest'

import M122 from '../../../supabase/migrations/0122_role_grouping.sql?raw'
import { adtNeedsWork, adtPath, parseRatingView, ratePath, sortAdts } from './views'
import type { LiveAdtRow } from './views'

const adt = (buyer_name: string, over: Partial<LiveAdtRow> = {}): LiveAdtRow => ({
  id: buyer_name,
  entity_id: buyer_name,
  buyer_name,
  buyer_country: 'UZ',
  status: 'active',
  max_amount: 1,
  currency_code: 'USD',
  total_count: 3,
  used: 0,
  grade_band: 'A',
  suspended_reason: null,
  set_at: '2026-01-01',
  grade: 'A1',
  ...over,
})

describe('credit ratings section', () => {
  it('opens on the work, whatever the address says', () => {
    expect(parseRatingView(null)).toBe('work')
    expect(parseRatingView('nonsense')).toBe('work')
    expect(parseRatingView('adt')).toBe('adt')
  })

  it('leads to the form on the buyer card', () => {
    expect(ratePath('e')).toBe('/entities/e?tab=rating&action=rate')
    expect(adtPath('e')).toBe('/entities/e?tab=rating&focus=adt&action=adt')
  })

  it('puts thresholds that stopped working first', () => {
    expect(adtNeedsWork(adt('a'))).toBe(false)
    expect(adtNeedsWork(adt('a', { used: 3 }))).toBe(true)
    expect(
      sortAdts([adt('a'), adt('c', { status: 'suspended' }), adt('b', { used: 3 })]).map((r) => r.buyer_name),
    ).toEqual(['b', 'c', 'a'])
  })

  it('reads views that answer under the reader’s own policies', () => {
    for (const v of ['v_current_ratings', 'v_live_adts']) {
      expect(M122).toContain(`create view tci.${v} with (security_invoker = true)`)
    }
  })
})
