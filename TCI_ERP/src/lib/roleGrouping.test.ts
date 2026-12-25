import { describe, expect, it } from 'vitest'

import M122 from '../../supabase/migrations/0122_role_grouping.sql?raw'
import { ROLE_GROUPINGS, actsAs, effectiveRoles, missingRoles, roleGroup } from './roleGrouping'

describe('role grouping (mirror of 0122)', () => {
  it('names the groups of the migration', () => {
    expect(M122).toContain(`check (role_grouping in (${ROLE_GROUPINGS.map((g) => `'${g}'`).join(', ')}))`)
    for (const g of ['credit', 'underwriting'] as const) {
      expect(M122).toContain(`when '${g}' then array[${roleGroup(g).map((r) => `'${r}'`).join(', ')}]::tci.user_role[]`)
    }
    expect(roleGroup('separate')).toEqual([])
  })

  it('joins only held roles, and only inside the group', () => {
    const held = ['sales', 'credit_underwriter', 'credit_analyst'] as const
    expect(effectiveRoles(held, 'credit_underwriter', 'separate')).toEqual(['credit_underwriter'])
    expect(effectiveRoles(held, 'credit_underwriter', 'credit')).toEqual(['credit_analyst', 'credit_underwriter'])
    expect(effectiveRoles(held, 'credit_analyst', 'underwriting')).toEqual(['credit_analyst', 'credit_underwriter'])
    expect(effectiveRoles(held, 'sales', 'underwriting')).toEqual(['sales'])
    expect(effectiveRoles(['credit_underwriter'], 'credit_underwriter', 'credit')).toEqual(['credit_underwriter'])
    expect(effectiveRoles(held, null, 'credit')).toEqual([])
    expect(M122).toContain('where r.user_id = (select auth.uid()) and r.role = any (g.roles)')
  })

  it('says which roles a person of the group lacks', () => {
    expect(missingRoles(['credit_underwriter'], 'underwriting')).toEqual(['credit_analyst', 'commercial_underwriter'])
    expect(missingRoles(['claims'], 'underwriting')).toEqual([])
    expect(missingRoles(['credit_underwriter'], 'separate')).toEqual([])
  })

  it('answers for one role or several', () => {
    expect(actsAs('claims', 'claims', 'sales')).toBe(true)
    expect(actsAs(['claims', 'sales'], 'sales')).toBe(true)
    expect(actsAs(['claims'], 'sales')).toBe(false)
    expect(actsAs(null, 'sales')).toBe(false)
  })
})
