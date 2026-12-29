import { describe, expect, it } from 'vitest'

import WORLDS from '../../../supabase/migrations/0096_demo_worlds.sql?raw'
import ENDORSEMENTS from '../../../supabase/migrations/0102_policy_endorsements.sql?raw'
import ACCOUNTS from '../../../supabase/migrations/0113_reinsurance_accounts.sql?raw'
import REINSURANCE from '../../../supabase/migrations/0109_reinsurance.sql?raw'
import DEBT from '../../../supabase/migrations/0135_buyer_debt.sql?raw'
import PERMITS from '../../../supabase/migrations/0148_payment_permits.sql?raw'
import COLLECTIONS from '../../../supabase/migrations/0142_collections.sql?raw'
import PARTIES from '../../../supabase/migrations/0138_payees_and_brokers.sql?raw'
import RECEIVABLES from '../../../supabase/migrations/0124_receivables.sql?raw'
import RESERVES from '../../../supabase/migrations/0117_reserves.sql?raw'
import TARIFF from '../../../supabase/migrations/0120_tariff.sql?raw'
import SEED from '../../../supabase/migrations/0097_demo_seed.sql?raw'
import {
  DEMO_AREAS,
  DEMO_NAME_PREFIX,
  DEMO_PASSWORD_MIN,
  areaCounts,
  demoPasswordProblem,
  inDemoWorld,
  mayToggleDemo,
  totalRows,
} from './model'

/** The array literal of `tci.demo_world_tables()` in 0096. */
function migrationTables(): string[] {
  const body = WORLDS.slice(WORLDS.indexOf('create function tci.demo_world_tables()'))
  const start = body.indexOf('array[')
  const array = body.slice(start, body.indexOf(']', start))
  return [...array.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]!)
}

describe('demo areas mirror the migration', () => {
  it('group every demo-world table exactly once', () => {
    const grouped = Object.values(DEMO_AREAS).flat()
    expect(new Set(grouped).size).toBe(grouped.length)
    // 0102 adds the endorsements to 0096's list
    expect(ENDORSEMENTS).toContain("'''policies'', ''policy_endorsements'', ''policy_status_history'''")
    // 0109 and 0113 the reinsurance tables
    const reinsurance = [...DEMO_AREAS.reinsurance]
    for (const table of reinsurance) expect(REINSURANCE + ACCOUNTS).toContain(`create table tci.${table} (`)
    const reserves = [...DEMO_AREAS.reserves]
    for (const table of reserves) expect(RESERVES).toContain(`create table tci.${table} (`)
    expect(DEMO_AREAS.tariff).toEqual(['tariff_calculations'])
    expect(TARIFF).toContain('create table tci.tariff_calculations (')
    expect([...DEMO_AREAS.receivables]).toEqual(['premium_followups', 'premium_statements'])
    for (const table of DEMO_AREAS.receivables) expect(RECEIVABLES).toContain(`create table tci.${table} (`)
    expect([...grouped].sort()).toEqual([...migrationTables(), 'policy_endorsements', ...reinsurance, ...reserves, ...DEMO_AREAS.tariff, ...DEMO_AREAS.receivables, ...DEMO_AREAS.debt, ...DEMO_AREAS.parties, ...DEMO_AREAS.collection, ...DEMO_AREAS.permits].sort())
    for (const table of DEMO_AREAS.parties) expect(PARTIES).toContain(`create table tci.${table} (`)
    for (const table of DEMO_AREAS.permits) expect(PERMITS).toContain(`create table tci.${table} (`)
    for (const table of DEMO_AREAS.collection) expect(COLLECTIONS).toContain(`create table tci.${table} (`)
    for (const table of DEMO_AREAS.debt) expect(DEBT).toContain(`create table tci.${table} (`)
    expect(grouped).toHaveLength(93)
  })

  it('name the rules the database enforces', () => {
    expect(WORLDS).toContain("new.name := 'DEMO ' || new.name;")
    expect(DEMO_NAME_PREFIX).toBe('DEMO ')
    expect(WORLDS).toContain(
      'using (is_demo = (select tci.demo_mode())) with check (is_demo = (select tci.demo_mode()))',
    )
    expect(SEED).toContain(
      `if p_password is not null and length(p_password) < ${DEMO_PASSWORD_MIN} then`,
    )
  })
})

describe('counts', () => {
  it('sum per area and in total, missing tables as zero', () => {
    const counts = { tables: { legal_entities: 18, claims: 1, tasks: 75, policies: 6 } }
    expect(areaCounts(counts)).toEqual([
      { area: 'companies', rows: 18 },
      { area: 'credit', rows: 0 },
      { area: 'policies', rows: 6 },
      { area: 'claims', rows: 1 },
      { area: 'reinsurance', rows: 0 },
      { area: 'reserves', rows: 0 },
      { area: 'tariff', rows: 0 },
      { area: 'parties', rows: 0 },
      { area: 'collection', rows: 0 },
      { area: 'permits', rows: 0 },
      { area: 'debt', rows: 0 },
      { area: 'receivables', rows: 0 },
      { area: 'agenda', rows: 75 },
    ])
    expect(totalRows(counts)).toBe(100)
    expect(totalRows(null)).toBe(0)
  })
})

describe('the demo password and the switch', () => {
  it('accepts empty or ≥ 12 characters', () => {
    expect(demoPasswordProblem('')).toBeNull()
    expect(demoPasswordProblem('short')).toBe('tooShort')
    expect(demoPasswordProblem('x'.repeat(12))).toBeNull()
  })

  it('keeps a demo account in the demo world', () => {
    expect(inDemoWorld({ isDemoUser: true, demoMode: false })).toBe(true)
    expect(inDemoWorld({ isDemoUser: false, demoMode: true })).toBe(true)
    expect(inDemoWorld({ isDemoUser: false, demoMode: false })).toBe(false)
    expect(inDemoWorld(null)).toBe(false)
    expect(mayToggleDemo({ isDemoUser: true, demoMode: true })).toBe(false)
    expect(mayToggleDemo({ isDemoUser: false, demoMode: true })).toBe(true)
  })
})
