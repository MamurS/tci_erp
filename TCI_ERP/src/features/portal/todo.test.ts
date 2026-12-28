import { describe, expect, it } from 'vitest'

import en from '../../i18n/locales/en.json'
import { PORTAL_NAV_GROUPS, PORTAL_NAV_ITEMS } from './navigation'
import { portalTodos, TODO_ORDER } from './todo'
import type { TodoFacts } from './todo'

const NONE: TodoFacts = { submissions: [], claims: [], claimable: [], endorsements: [], declarations: [], instalments: [], premiums: [], statements: [], debtsDue: [] }
const NOW = new Date('2026-12-25T08:00:00Z')
const premium = { policy_id: 'p', policy_number: 'TCI-1', currency_code: 'USD' }
const instalment = (id: string, due_date: string, outstanding: number, overdue: boolean) => ({
  id, policy_id: 'p', due_date, outstanding, overdue, derived_status: overdue ? 'overdue' : 'pending',
})

describe('what waits on the policyholder', () => {
  it('is empty when nothing does', () => {
    expect(portalTodos(NONE, NOW)).toEqual([])
    expect(
      portalTodos(
        {
          ...NONE,
          submissions: [{ id: '1', request_number: 'IR-1', status: 'underwriting' }],
          claims: [{ id: '1', claim_number: 'CL-1', buyer_name: 'B', status: 'under_assessment' }],
          instalments: [instalment('a', '2027-03-01', 100, false), instalment('b', '2026-12-01', 0, false)],
          premiums: [premium],
        },
        NOW,
      ),
    ).toEqual([])
  })

  it('adds up what is overdue on a policy, since the oldest instalment, before anything else', () => {
    const todos = portalTodos(
      {
        ...NONE,
        submissions: [{ id: '1', request_number: 'IR-1', status: 'client_review' }],
        endorsements: [{ id: 'e', endorsement_number: 2, status: 'proposed', effective_date: '2027-01-01' }],
        declarations: [
          { id: 'd', policy_number: 'TCI-1', period_start: '2026-07-01', period_end: '2026-09-30', status: 'draft', superseded: false },
          { id: 'x', policy_number: 'TCI-1', period_start: '2026-04-01', period_end: '2026-06-30', status: 'disputed', superseded: true },
        ],
        instalments: [instalment('b', '2026-12-07', 100.1, true), instalment('a', '2026-09-07', 0.2, true), instalment('c', '2027-01-05', 50, false)],
        premiums: [premium],
      },
      NOW,
    )
    expect(todos.map((t) => t.kind)).toEqual(['premiumOverdue', 'endorsement', 'submissionAnswer', 'declarationDraft', 'premiumSoon'])
    expect(todos[0]).toMatchObject({ amount: 100.3, currency: 'USD', date: '2026-09-07', late: true })
  })

  it('offers a claim only when the waiting period is over and none exists', () => {
    const row = { noa_id: 'n', buyer_name: 'B', overdue_amount: 5, currency_code: 'EUR', claimable_from: '2026-12-01', claimable_now: true, claim_exists: false }
    const kinds = (r: Partial<typeof row>) => portalTodos({ ...NONE, claimable: [{ ...row, ...r }] }, NOW).map((t) => t.kind)
    expect(kinds({})).toEqual(['claimReady'])
    expect(kinds({ claimable_now: false })).toEqual([])
    expect(kinds({ claim_exists: true })).toEqual([])
  })

  it('asks for the debts before the draft declaration', () => {
    const [todo] = portalTodos({ ...NONE, debtsDue: [{ policy_id: 'p', policy_number: 'TCI-1', date: '2026-11-30' }] }, NOW)
    expect(todo).toMatchObject({ kind: 'debtReport', to: '/portal/debt', date: '2026-11-30', params: { policy: 'TCI-1' } })
  })

  it('every kind and every group has its words, and leads to a portal section', () => {
    for (const kind of TODO_ORDER) expect(Object.keys(en.portal.todo[kind])).toEqual(['title', 'hint', 'action'])
    for (const group of PORTAL_NAV_GROUPS) if (group.key) expect(en.portal.groups).toHaveProperty(group.key)
    for (const item of PORTAL_NAV_ITEMS) expect(en.portal.nav).toHaveProperty(item.key)
  })
})
