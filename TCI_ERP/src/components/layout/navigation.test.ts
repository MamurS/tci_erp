/** The sidebar map IS the route guard: what a role cannot see, it cannot
 * open by URL either. */

import { describe, expect, it } from 'vitest'

import { NAV_ITEMS, canAccessPath, matchNavItem, navItemsForRoles } from './navigation'
import type { UserRole } from '../../lib/roles'

const keys = (roles: UserRole[]) => navItemsForRoles(roles).map((i) => i.key)
/** The departments' screens, without the user guide every staff role has (tested apart). */
const screens = (roles: UserRole[]) => keys(roles).filter((k) => k !== 'help')

describe('role → screen map', () => {
  it('every staff role opens the user guide; a client reads it in the portal instead', () => {
    for (const role of ['admin', 'sales', 'commercial_underwriter', 'credit_underwriter', 'credit_analyst', 'claims', 'information_manager', 'general_director', 'finance_director'] as const) {
      expect(keys([role])).toContain('help')
      expect(canAccessPath([role], '/help/credit-decide')).toBe(true)
    }
    expect(keys(['client'])).not.toContain('help')
  })

  it('admin sees everything', () => {
    expect(keys(['admin'])).toEqual(NAV_ITEMS.map((i) => i.key))
  })

  it('matches the documented map per role', () => {
    expect(screens(['credit_underwriter'])).toEqual([
      'dashboard',
      'agenda',
      'entities',
      'requests',
      'limits',
      'sectors',
      'sanctions',
      'declarations',
      'overdues',
      'claims',
      'reinsurance',
      'reserves',
    ])
    expect(screens(['commercial_underwriter'])).toEqual([
      'dashboard',
      'agenda',
      'entities',
      'requests',
      'limits',
      'sanctions',
      'policies',
      'premium',
      'declarations',
      'overdues',
      'claims',
      'permits',
      'reinsurance',
      'reserves',
    ])
    // Sales chases declarations (the declaration_due tasks are theirs) and
    // sees the overdue queue, but does not accept or dispute.
    expect(screens(['sales'])).toEqual([
      'dashboard',
      'agenda',
      'entities',
      'requests',
      'limits',
      'sanctions',
      'policies',
      'premium',
      'declarations',
      'overdues',
    ])
    expect(screens(['information_manager'])).toEqual(['dashboard', 'agenda', 'entities', 'sanctions', 'data'])
    expect(screens(['credit_analyst'])).toEqual(['dashboard', 'agenda', 'entities', 'ratings', 'limits', 'sectors', 'sanctions'])
    expect(screens(['claims'])).toEqual([
      'dashboard',
      'agenda',
      'entities',
      'sanctions',
      'overdues',
      'claims',
      'permits',
      'reinsurance',
      'reserves',
    ])
    for (const role of ['general_director', 'finance_director'] as const)
      expect(screens([role])).toEqual(['dashboard', 'agenda', 'entities', 'sanctions', 'policies', 'overdues', 'claims', 'permits'])
  })

  it('only admin sees the admin section', () => {
    for (const role of [
      'sales',
      'commercial_underwriter',
      'credit_underwriter',
      'claims',
      'information_manager',
      'client',
    ] as const) {
      expect(keys([role])).not.toContain('admin')
    }
  })

  it('multi-role users get the union', () => {
    expect(screens(['claims', 'sales'])).toEqual([
      'dashboard',
      'agenda',
      'entities',
      'requests',
      'limits',
      'sanctions',
      'policies',
      'premium',
      'declarations',
      'overdues',
      'claims',
      'permits',
      'reinsurance',
      'reserves',
    ])
  })

  it('the Agenda is staff-only — refresh_agenda refuses a client', () => {
    expect(keys(['client'])).not.toContain('agenda')
    expect(canAccessPath(['client'], '/agenda')).toBe(false)
    for (const role of [
      'admin',
      'sales',
      'commercial_underwriter',
      'credit_underwriter',
      'claims',
      'information_manager',
    ] as const) {
      expect(keys([role])).toContain('agenda')
    }
  })

  it('a user with no roles sees nothing', () => {
    expect(screens([])).toEqual([])
  })
})

describe('route guard', () => {
  it('sub-paths inherit their section', () => {
    expect(matchNavItem('/entities/abc-123')?.key).toBe('entities')
    expect(matchNavItem('/entities/abc/statements/new')?.key).toBe('entities')
    expect(matchNavItem('/limits/req-1')?.key).toBe('limits')
    expect(matchNavItem('/requests/ir-1')?.key).toBe('requests')
    expect(matchNavItem('/policies/new')?.key).toBe('policies')
    expect(matchNavItem('/')?.key).toBe('dashboard')
  })

  it('grants exactly what the sidebar shows', () => {
    expect(canAccessPath(['claims'], '/claims')).toBe(true)
    expect(canAccessPath(['claims'], '/reinsurance/rt-1')).toBe(true)
    expect(canAccessPath(['claims'], '/reserves/rv-1')).toBe(true)
    expect(canAccessPath(['sales'], '/reserves')).toBe(false)
    expect(canAccessPath(['sales'], '/reinsurance')).toBe(false)
    expect(canAccessPath(['client'], '/reinsurance')).toBe(false)
    expect(canAccessPath(['claims'], '/limits')).toBe(false)
    expect(canAccessPath(['claims'], '/limits/req-1')).toBe(false)
    expect(canAccessPath(['claims'], '/requests')).toBe(false)
    expect(canAccessPath(['sales'], '/requests/ir-1')).toBe(true)
    expect(canAccessPath(['information_manager'], '/requests')).toBe(false)
    expect(canAccessPath(['information_manager'], '/entities/abc')).toBe(true)
    expect(canAccessPath(['information_manager'], '/policies')).toBe(false)
    expect(canAccessPath(['information_manager'], '/data/requests/abc')).toBe(true)
    expect(canAccessPath(['sales', 'credit_underwriter'], '/data')).toBe(false)
    // «Сектора» (0085): credit analysis works it, credit underwriting and admin read it
    expect(canAccessPath(['credit_analyst'], '/sectors/abc')).toBe(true)
    expect(canAccessPath(['credit_underwriter'], '/sectors')).toBe(true)
    expect(canAccessPath(['sales'], '/sectors')).toBe(false)
    expect(canAccessPath(['commercial_underwriter'], '/sectors/abc')).toBe(false)
    expect(canAccessPath(['client'], '/sectors')).toBe(false)
    expect(canAccessPath(['sales'], '/admin')).toBe(false)
    // The brochure is the fixed offer template now: no section of its own,
    // and /brochure is only a redirect to the submissions.
    expect(matchNavItem('/brochure')).toBeNull()
    expect(keys(['admin', 'sales'])).not.toContain('brochure')
    expect(canAccessPath(['admin'], '/admin')).toBe(true)
  })

  it('denies everything to a user with no roles', () => {
    expect(canAccessPath([], '/')).toBe(false)
    expect(canAccessPath([], '/entities')).toBe(false)
  })

  it('leaves unguarded paths (404, redirects) alone', () => {
    expect(canAccessPath(['claims'], '/no-access')).toBe(true)
    expect(canAccessPath(['claims'], '/something-else')).toBe(true)
  })
})
