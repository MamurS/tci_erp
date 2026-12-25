import { describe, expect, it } from 'vitest'

import M65 from '../../../supabase/migrations/0065_admin_technical_only.sql?raw'
import M69 from '../../../supabase/migrations/0069_credit_analysis.sql?raw'
import { USER_ROLES } from '../../lib/roles'
import { ENTITY_WRITERS, mayConfirmRating, mayRate, mayWriteEntities } from './access'

const roleArray = (roles: readonly string[]) => roles.map((r) => `'${r}'::tci.user_role`).join(', ')

describe('company and rating access (0065: admin is technical)', () => {
  it('mirrors the write policies on companies and ratings', () => {
    expect(M65).toContain(`alter policy "legal_entities: staff write" on tci.legal_entities
  using (tci.has_role(VARIADIC ARRAY[${roleArray(ENTITY_WRITERS)}]))`)
    expect(M69).toContain(`alter policy "credit_assessments: credit write" on tci.credit_assessments
  using (tci.has_capability('rate'))`)
  })

  it('offers the company form to the business desks, never to admin or claims', () => {
    for (const r of ENTITY_WRITERS) expect(mayWriteEntities([r])).toBe(true)
    expect(mayWriteEntities(['admin'])).toBe(false)
    expect(mayWriteEntities(['claims'])).toBe(false)
    expect(mayWriteEntities(['client'])).toBe(false)
  })

  it('offers «calculate rating» to credit analysts only (0122)', () => {
    for (const r of USER_ROLES) expect(mayRate([r])).toBe(r === 'credit_analyst')
    expect(mayRate(['credit_analyst', 'credit_underwriter'])).toBe(true)
  })

  it('offers «confirm» on an unconfirmed rating, never to the one who calculated it', () => {
    const rating = { created_by: 'u1', confirmed_at: null }
    expect(mayConfirmRating(['credit_analyst'], rating, 'u2')).toBe(true)
    expect(mayConfirmRating(['credit_analyst'], rating, 'u1')).toBe(false)
    expect(mayConfirmRating(['credit_underwriter'], rating, 'u2')).toBe(false)
    expect(mayConfirmRating(['credit_analyst'], { ...rating, confirmed_at: '2026-10-23' }, 'u2')).toBe(false)
    expect(mayConfirmRating(['credit_analyst'], null, 'u2')).toBe(false)
    expect(M69).toContain("raise exception 'four_eyes_own_rating: you calculated this rating and cannot confirm it'")
  })
})
