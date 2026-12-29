/** The mirror of 0148: who still answers, what stops a payment, and the
 * words of every state and refusal in three languages. */

import { describe, expect, it } from 'vitest'

import MIGRATION from '../../../supabase/migrations/0148_payment_permits.sql?raw'
import en from '../../i18n/locales/en.json'
import ru from '../../i18n/locales/ru.json'
import uz from '../../i18n/locales/uz.json'
import { PERMIT_ROLES, PERMIT_STATUSES, answerAs, clearanceState, mayCancel, openFirst } from './model'
import type { Permit, PermitAnswer } from './model'

const permit = (over: Partial<Permit> = {}): Permit => ({
  id: 'p', kind: 'claim', claim_id: 'c', claim_number: 'CL-2026-0001', policy_id: 'pol', policy_number: 'TCI-1',
  entity_id: 'e', entity_name: 'Holder', block: 'company', amount: 100, currency_code: 'USD', reason: 'why',
  requested_by: 'asker', requester: null, requested_at: '2026-12-29T00:00:00Z', status: 'requested', closed_at: null,
  flags: [], answers: [], ...over,
})
const answer = (over: Partial<PermitAnswer> = {}): PermitAnswer => ({
  role: 'general_director', user_id: 'g', person: null, allowed: true, reason: 'r', answered_at: '2026-12-29T01:00:00Z', ...over,
})

describe('payment permits (0148)', () => {
  it('names the roles and states of the migration', () => {
    expect(MIGRATION).toContain("require_role('general_director', 'finance_director')")
    for (const s of PERMIT_STATUSES) expect(MIGRATION).toContain(`'${s}'`)
    for (const d of [en, ru, uz]) {
      expect(Object.keys(d.permits.status).sort()).toEqual([...PERMIT_STATUSES].sort())
      for (const r of PERMIT_ROLES) expect(d.roles[r]).toBeTruthy()
    }
  })

  it('each director answers once, two people, never whoever asked', () => {
    expect(answerAs(permit(), ['general_director'], 'g')).toEqual({ role: 'general_director' })
    expect(answerAs(permit(), ['claims'], 'x')).toBeNull()
    expect(answerAs(permit(), ['finance_director'], 'asker')).toEqual({ blocked: 'ownRequest' })
    const one = permit({ answers: [answer()] })
    expect(answerAs(one, ['general_director'], 'g')).toBeNull()
    expect(answerAs(one, ['finance_director'], 'g')).toEqual({ blocked: 'otherRole' })
    expect(answerAs(one, ['finance_director'], 'f')).toEqual({ role: 'finance_director' })
    expect(answerAs(permit({ status: 'approved' }), ['finance_director'], 'f')).toBeNull()
  })

  it('an unreviewed match stops the payment whatever the permit says', () => {
    const c = { block: null, pending: false, entity_id: 'e', open: null }
    expect(clearanceState(c)).toBe('clear')
    expect(clearanceState({ ...c, block: 'company' })).toBe('needed')
    expect(clearanceState({ ...c, block: 'company', open: permit() })).toBe('asked')
    expect(clearanceState({ ...c, block: 'company', open: permit({ status: 'approved' }) })).toBe('allowed')
    expect(clearanceState({ ...c, block: 'company', pending: true, open: permit({ status: 'approved' }) })).toBe('pending')
  })

  it('whoever asks may take it back while it is open; the list opens with one’s own work', () => {
    expect(mayCancel(permit(), ['claims'])).toBe(true)
    expect(mayCancel(permit({ kind: 'premium_refund' }), ['claims'])).toBe(false)
    expect(mayCancel(permit({ closed_at: 'x', status: 'refused' }), ['claims'])).toBe(false)
    const answered = permit({ id: 'a', requested_at: '2026-12-01T00:00:00Z', answers: [answer()] })
    expect(openFirst([answered, permit({ id: 'b' }), permit({ id: 'z', closed_at: 'x' })], ['general_director'], 'g').map((p) => p.id)).toEqual(['b', 'a'])
  })
})
