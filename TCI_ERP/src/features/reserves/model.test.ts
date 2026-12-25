import { describe, expect, it } from 'vitest'

import MIGRATION from '../../../supabase/migrations/0117_reserves.sql?raw'
import {
  COMPONENTS,
  LINE_BASES,
  LOSS_ESTIMATE_STATUSES,
  VALUATION_WINDOW_DAYS,
  assumptionsValid,
  figureOf,
  lastQuarterEnd,
  lossRows,
  policyRows,
  sumLines,
  totalOf,
} from './model'
import type { Assumptions, ReserveLine } from './model'

const line = (over: Partial<ReserveLine>): ReserveLine => ({
  component: 'reported', policy_id: 'p', claim_id: null, notification_id: null, entity_id: null, currency_code: 'USD',
  statutory: 0, estimate: 0, ceded_statutory: 0, ceded_estimate: 0, rate_uzs: 10, loss_date: null, basis: 'claimed', detail: {},
  policy_number: 'TCI-1', policyholder: 'A', claim_number: null, buyer: null, ...over,
})
const DEFAULTS: Assumptions = {
  acquisition_pct: 0, prevention_pct: 0, handling_pct: 3, ibnr_min_pct: 10, loss_ratio_pct: 50, reporting_lag_months: 6, overdue_pct: [10, 25, 50, 75],
}

describe('reserves', () => {
  it('name what the database calls its lines', () => {
    for (const c of COMPONENTS) expect(MIGRATION).toContain(`'${c}'`)
    for (const b of LINE_BASES) expect(MIGRATION).toContain(`'${b}'`)
    expect(MIGRATION).toContain(`v_c.status not in (${LOSS_ESTIMATE_STATUSES.map((s) => `'${s}'`).join(', ')})`)
    expect(MIGRATION).toContain(`tci.offer_today() - ${VALUATION_WINDOW_DAYS}`)
  })

  it('add up in UZS, recoveries apart and a missing rate counted', () => {
    const { components, missingRates } = sumLines([
      line({ claim_id: 'c', statutory: 100, estimate: 60, ceded_statutory: 40, ceded_estimate: 24 }),
      line({ component: 'handling', claim_id: 'c', statutory: 3, estimate: 2 }),
      line({ component: 'recovery', claim_id: 'c', estimate: 50, ceded_estimate: 20 }),
      line({ claim_id: 'x', estimate: 999, rate_uzs: null }),
    ])
    expect(missingRates).toBe(1)
    expect(totalOf(components, 'statutory')).toEqual({ gross: 1030, ceded: 400, net: 630 })
    expect(totalOf(components, 'estimate')).toEqual({ gross: 620, ceded: 240, net: 380 })
    expect(figureOf(components, 'recovery', 'estimate').net).toBe(300)
    expect(figureOf(components, 'ibnr', 'estimate').gross).toBe(0)
  })

  it('put a loss, its handling and its recovery in one row, the largest first', () => {
    const rows = lossRows([
      line({ component: 'handling', claim_id: 'a', estimate: 1 }),
      line({ claim_id: 'a', estimate: 10 }),
      line({ component: 'notified', notification_id: 'n', estimate: 20 }),
      line({ component: 'recovery', claim_id: 'paid', estimate: 5 }),
      line({ component: 'unearned', estimate: 1000 }),
    ])
    expect(rows.map((r) => r.key)).toEqual(['n', 'a', 'paid'])
    expect(rows[1]).toMatchObject({ handling: 1, line: { component: 'reported', estimate: 10 } })
    // Paid in full: nothing reserved, something expected back.
    expect(rows[2]).toMatchObject({ recovery: 5, line: { estimate: 0 } })
  })

  it('show a policy once, with its premium', () => {
    expect(
      policyRows([
        line({ component: 'ibnr', statutory: 6, estimate: 7 }),
        line({ component: 'unearned', statutory: 60, estimate: 35, detail: { written: 60, earned: 25 } }),
      ]),
    ).toMatchObject([{ written: 60, earned: 25, unearned: { statutory: 60, estimate: 35 }, ibnr: { statutory: 6, estimate: 7 } }])
  })

  it('offer the last quarter end', () => {
    expect(lastQuarterEnd('2026-12-25')).toBe('2026-09-30')
    expect(lastQuarterEnd('2026-02-01')).toBe('2025-12-31')
    expect(lastQuarterEnd('2026-04-01')).toBe('2026-03-31')
  })

  it('accept the assumptions the database accepts', () => {
    expect(assumptionsValid(DEFAULTS)).toBe(true)
    expect(assumptionsValid({ ...DEFAULTS, handling_pct: 3.5 })).toBe(false)
    expect(assumptionsValid({ ...DEFAULTS, ibnr_min_pct: 9 })).toBe(false)
    expect(assumptionsValid({ ...DEFAULTS, acquisition_pct: 60, prevention_pct: 40 })).toBe(false)
    expect(assumptionsValid({ ...DEFAULTS, overdue_pct: [10, 5, 50, 75] })).toBe(false)
    expect(assumptionsValid({ ...DEFAULTS, reporting_lag_months: Number.NaN })).toBe(false)
    expect(MIGRATION).toContain("(p ->> 'handling_pct')::numeric between 0 and 3")
    expect(MIGRATION).toContain("(p ->> 'ibnr_min_pct')::numeric between 10 and 100")
    expect(MIGRATION).toContain("(p ->> 'loss_ratio_pct')::numeric between 0 and 300")
  })
})
