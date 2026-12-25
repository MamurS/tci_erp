import { describe, expect, it } from 'vitest'

import M122 from '../../supabase/migrations/0122_role_grouping.sql?raw'
import { USER_ROLES } from './roles'
import { CREDIT_CAPABILITIES, hasCapability } from './creditAnalysis'

describe('credit capabilities (mirror of tci.has_capability, 0122)', () => {
  it('gives rating to the analyst and the decision to the underwriter', () => {
    for (const cap of CREDIT_CAPABILITIES) {
      const owner = cap === 'decide' ? 'credit_underwriter' : 'credit_analyst'
      for (const role of USER_ROLES) expect(hasCapability([role], cap)).toBe(role === owner)
      expect(M122).toContain(`when '${cap}' then tci.has_role('${owner}')`)
    }
  })

  it('gives both to whoever acts in both', () => {
    for (const cap of CREDIT_CAPABILITIES) expect(hasCapability(['credit_analyst', 'credit_underwriter'], cap)).toBe(true)
  })

  it('sends the rating tasks to the analysts', () => {
    expect(M122).toMatch(/function tci\.rating_task_role[\s\S]*?select 'credit_analyst'::tci\.user_role/)
  })
})
