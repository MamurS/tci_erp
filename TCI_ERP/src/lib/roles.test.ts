/** Contract test: the frontend role model must mirror migration 0016
 * (the recreated tci.user_role enum + multi-role user_roles) and 0017
 * (grade bands). */

import { describe, expect, it } from 'vitest'

import MIGRATION from '../../supabase/migrations/0016_department_roles.sql?raw'
import MIGRATION_0017 from '../../supabase/migrations/0017_authority_matrix.sql?raw'
import MIGRATION_0062 from '../../supabase/migrations/0062_sign_in_notice.sql?raw'
import MIGRATION_0068 from '../../supabase/migrations/0068_credit_analyst_role.sql?raw'
import MIGRATION_0147 from '../../supabase/migrations/0147_payment_permit_enums.sql?raw'
import M155 from '../../supabase/migrations/0155_rating_scale_1_to_10.sql?raw'
import {
  GRADE_BANDS,
  clientRoleBlocked,
  STAFF_ROLES,
  USER_ROLES,
  bandForGrade,
  hasRole,
  isStaff,
  isUserRole,
} from './roles'

describe('role set (mirror of the tci.user_role enum)', () => {
  it('is exactly the department set', () => {
    expect(USER_ROLES).toEqual([
      'admin',
      'sales',
      'commercial_underwriter',
      'credit_underwriter',
      'credit_analyst',
      'claims',
      'information_manager',
      'general_director',
      'finance_director',
      'client',
    ])
    for (const role of USER_ROLES) {
      expect(MIGRATION + MIGRATION_0068 + MIGRATION_0147).toContain(`'${role}'`)
    }
    expect(MIGRATION_0147).toContain("add value if not exists 'general_director' after 'information_manager'")
    expect(MIGRATION_0147).toContain("add value if not exists 'finance_director' after 'general_director'")
    // 0068 places it next to credit underwriting, as the list does
    expect(MIGRATION_0068).toContain("add value if not exists 'credit_analyst' after 'credit_underwriter'")
  })

  it('drops the pre-3b roles', () => {
    for (const gone of ['senior_underwriter', 'underwriter', 'policyholder']) {
      expect(isUserRole(gone)).toBe(false)
      expect(USER_ROLES as readonly string[]).not.toContain(gone)
    }
  })

  it('maps the old roles the way the migration does', () => {
    expect(MIGRATION).toContain("when 'underwriter'        then 'credit_underwriter'")
    expect(MIGRATION).toContain("when 'senior_underwriter' then 'credit_underwriter'")
    expect(MIGRATION).toContain("when 'policyholder'       then 'client'")
  })

  it('allows several roles per user (composite primary key)', () => {
    expect(MIGRATION).toContain('alter table tci.user_roles add primary key (user_id, role)')
  })

  it('staff = everyone except client (mirror of tci.is_staff)', () => {
    expect(STAFF_ROLES).not.toContain('client')
    expect(STAFF_ROLES).toHaveLength(USER_ROLES.length - 1)
    expect(isStaff(['client'])).toBe(false)
    expect(isStaff([])).toBe(false)
    expect(isStaff(['claims'])).toBe(true)
    expect(isStaff(['client', 'sales'])).toBe(true)
    expect(MIGRATION).toContain("where user_id = (select auth.uid()) and role <> 'client'")
  })

  it('hasRole matches ANY of the wanted roles (mirror of tci.has_role)', () => {
    expect(hasRole(['sales'], 'admin', 'sales')).toBe(true)
    expect(hasRole(['sales'], 'admin')).toBe(false)
    expect(hasRole([], 'admin')).toBe(false)
    expect(MIGRATION).toContain('where user_id = (select auth.uid()) and role = any(p_roles)')
  })
})

describe('grade bands (mirror of tci.grade_band + grade_band_for_assessment)', () => {
  it('is the fixed band-name set', () => {
    expect(GRADE_BANDS).toEqual(['A', 'B', 'C', 'D', 'unrated'])
    expect(MIGRATION_0017).toContain(
      "create type tci.grade_band as enum ('A', 'B', 'C', 'D', 'unrated')",
    )
  })

  it('band = where the grade stands on the scale, as tci.grade_band_of (0155)', () => {
    expect(M155).toContain("when p_grade in ('1', '2', '3') then 'A'::tci.grade_band")
    expect(M155).toContain("when p_grade in ('4', '5') then 'B'::tci.grade_band")
    expect(M155).toContain("when p_grade in ('6', '7') then 'C'::tci.grade_band")
    expect(M155).toContain("when p_grade in ('8', '9', '10') then 'D'::tci.grade_band")
    expect(bandForGrade('1')).toBe('A')
    expect(bandForGrade('3')).toBe('A')
    expect(bandForGrade('4')).toBe('B')
    expect(bandForGrade('5')).toBe('B')
    expect(bandForGrade('6')).toBe('C')
    expect(bandForGrade('7')).toBe('C')
    expect(bandForGrade('8')).toBe('D')
    expect(bandForGrade('10')).toBe('D')
  })

  it('anything unknown, empty or absent is unrated', () => {
    expect(bandForGrade(null)).toBe('unrated')
    expect(bandForGrade(undefined)).toBe('unrated')
    expect(bandForGrade('')).toBe('unrated')
    expect(bandForGrade('Z9')).toBe('unrated')
    expect(bandForGrade('B2')).toBe('unrated')
  })
})

describe('a portal client holds no other role (0062)', () => {
  it('the role editor blocks the combination the database refuses', () => {
    // nothing chosen: everything is open
    expect(USER_ROLES.some((r) => clientRoleBlocked([], r))).toBe(false)
    // a staff role chosen: client is blocked, other staff roles are not
    expect(clientRoleBlocked(['sales'], 'client')).toBe(true)
    expect(clientRoleBlocked(['sales'], 'claims')).toBe(false)
    // client chosen: every staff role is blocked
    for (const role of STAFF_ROLES) expect(clientRoleBlocked(['client'], role)).toBe(true)
    // what is already ticked can always be unticked
    expect(clientRoleBlocked(['client', 'sales'], 'client')).toBe(false)
    expect(clientRoleBlocked(['client', 'sales'], 'sales')).toBe(false)
  })

  it('mirrors the trigger on tci.user_roles', () => {
    expect(MIGRATION_0062).toContain('create trigger user_roles_client_exclusive')
    expect(MIGRATION_0062).toContain('after insert or update on tci.user_roles')
    expect(MIGRATION_0062).toContain(
      "raise exception 'client_role_exclusive: a portal client holds no other role'",
    )
  })
})
