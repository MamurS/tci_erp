import { describe, expect, it } from 'vitest'

import MIGRATION from '../../../supabase/migrations/0109_reinsurance.sql?raw'
import {
  TREATY_BASES,
  TREATY_KINDS,
  activationGaps,
  attentionReason,
  bookTotals,
  byAttention,
  draftOf,
  emptyTreaty,
  mayWriteReinsurance,
  maySave,
  savePayload,
  shareTotal,
  sortTreaties,
  treatyCost,
  REINSURANCE_READERS,
} from './model'
import type { BuyerRetention, Treaty } from './model'

const buyer = (over: Partial<BuyerRetention>): BuyerRetention => ({
  entity_id: 'b',
  entity_name: 'B',
  country_code: 'KZ',
  limits_count: 1,
  policies_count: 1,
  gross_uzs: 100,
  quota_share_uzs: 40,
  excess_uzs: 0,
  net_uzs: 60,
  over_capacity_uzs: 0,
  excluded_uzs: 0,
  exclusion: null,
  unattached_uzs: 0,
  missing_rates: 0,
  needs_acceptance: false,
  ...over,
})

const treaty = (over: Partial<Treaty>): Treaty => ({
  id: 't',
  treaty_number: 'RT-2026-0001',
  name: 'QS',
  kind: 'quota_share',
  basis: 'risks_attaching',
  status: 'draft',
  state: 'draft',
  period_from: '2026-01-01',
  period_to: '2026-12-31',
  currency_code: 'USD',
  cession_pct: 40,
  max_buyer_liability: 1000000,
  commission_pct: 25,
  sl_attachment_pct: null,
  sl_limit_pct: null,
  max_payment_terms_days: null,
  excluded_countries: [],
  reference: null,
  notes: null,
  terminated_on: null,
  termination_reason: null,
  participants: [
    { entity_id: 'r1', name: 'R1', country_code: 'CH', share_pct: 60, is_lead: true },
    { entity_id: 'r2', name: 'R2', country_code: 'DE', share_pct: 40, is_lead: false },
  ],
  layers: [],
  ceded_premium_uzs: 100,
  commission_uzs: 25,
  ceded_losses_uzs: 30,
  net_premium_uzs: null,
  net_losses_uzs: null,
  missing_rates: 0,
  ...over,
})

describe('reinsurance — the book', () => {
  it('adds the book up and finds the largest retention', () => {
    const t = bookTotals([
      buyer({}),
      buyer({ entity_id: 'c', net_uzs: 90, gross_uzs: 300, over_capacity_uzs: 5 }),
    ])
    expect(t).toMatchObject({ gross: 400, net: 150, ceded: 250, cededShare: 0.625, attention: 1 })
    expect(t.largest?.entity_id).toBe('c')
    expect(bookTotals([]).cededShare).toBeNull()
  })

  it('names why a risk stays, the capacity first', () => {
    expect(attentionReason(buyer({}))).toBeNull()
    expect(attentionReason(buyer({ over_capacity_uzs: 1, excluded_uzs: 1 }))).toBe('overCapacity')
    expect(attentionReason(buyer({ excluded_uzs: 1, exclusion: 'country' }))).toBe(
      'excludedCountry',
    )
    expect(attentionReason(buyer({ excluded_uzs: 1, exclusion: 'payment_terms' }))).toBe(
      'excludedTerms',
    )
    expect(attentionReason(buyer({ unattached_uzs: 1 }))).toBe('unattached')
    const order = byAttention([
      buyer({ entity_id: 'big', net_uzs: 900 }),
      buyer({ entity_id: 'x', unattached_uzs: 1 }),
    ])
    expect(order.map((r) => r.entity_id)).toEqual(['x', 'big'])
  })

  it('lists active treaties first and counts what one has cost', () => {
    const list = sortTreaties([
      treaty({ id: 'd' }),
      treaty({ id: 'a', state: 'active', kind: 'stop_loss' }),
      treaty({ id: 'q', state: 'active' }),
    ])
    expect(list.map((t) => t.id)).toEqual(['q', 'a', 'd'])
    expect(treatyCost(treaty({}))).toBe(45)
    expect(treatyCost(treaty({ ceded_premium_uzs: null }))).toBeNull()
  })
})

describe('reinsurance — the draft', () => {
  it('names what activation would refuse', () => {
    expect(activationGaps(treaty({}))).toEqual([])
    expect(activationGaps(treaty({ commission_pct: null, participants: [] }))).toEqual([
      'terms',
      'panel',
    ])
    expect(activationGaps(treaty({ kind: 'excess_of_loss' }))).toEqual(['layers'])
    const layer = { reinstatements: null, deposit_premium: 0, rate_pct: 0 }
    const layers = [
      { layer_no: 1, retention: 50, layer_limit: 50, ...layer },
      { layer_no: 2, retention: 120, layer_limit: 50, ...layer },
    ]
    expect(activationGaps(treaty({ kind: 'excess_of_loss', layers }))).toEqual(['layersGap'])
    expect(
      activationGaps(
        treaty({
          participants: [
            { entity_id: 'r', name: 'R', country_code: null, share_pct: 60, is_lead: false },
          ],
        }),
      ),
    ).toEqual(['share', 'lead'])
  })

  it('round-trips a treaty through the form and drops the empty lines', () => {
    const p = savePayload(draftOf(treaty({})))
    expect(p.terms).toMatchObject({
      kind: 'quota_share',
      basis: 'risks_attaching',
      cession_pct: 40,
      max_payment_terms_days: null,
    })
    expect(p.participants).toHaveLength(2)
    expect(p.layers).toEqual([])
    const fresh = emptyTreaty('2026-12-25')
    expect(fresh.period_from).toBe('2027-01-01')
    expect(emptyTreaty('2026-03-01').period_from).toBe('2026-01-01')
    expect(maySave(fresh)).toBe(false)
    expect(maySave({ ...fresh, name: 'QS 2027' })).toBe(true)
    expect(savePayload(fresh).participants).toEqual([])
    expect(
      shareTotal([
        { entity_id: 'a', share_pct: '60', is_lead: true },
        { entity_id: null, share_pct: '', is_lead: false },
      ]),
    ).toBe(60)
  })
})

describe('reinsurance — contract with 0109', () => {
  it('mirrors the kinds, the bases, the readers and the writer', () => {
    expect(MIGRATION).toContain(`check (kind in (${TREATY_KINDS.map((k) => `'${k}'`).join(', ')}))`)
    expect([...TREATY_BASES].sort()).toEqual(['losses_occurring', 'risks_attaching'])
    expect(MIGRATION).toContain("check (basis in ('risks_attaching', 'losses_occurring'))")
    expect(MIGRATION).toContain(
      `using (tci.has_role(${REINSURANCE_READERS.map((r) => `'${r}'`).join(', ')}))`,
    )
    const writers = MIGRATION.match(/perform tci\.require_role\('commercial_underwriter'\);/g)
    expect(writers).toHaveLength(5)
    expect(mayWriteReinsurance('commercial_underwriter')).toBe(true)
    expect(mayWriteReinsurance('admin')).toBe(false)
  })

  it('mirrors the checks of the activation', () => {
    expect(MIGRATION).toContain('if v_share is distinct from 100 then')
    expect(MIGRATION).toContain('and active and is_lead) <> 1 then')
    expect(MIGRATION).toContain('where x.below is not null and x.below <> x.retention')
  })
})
