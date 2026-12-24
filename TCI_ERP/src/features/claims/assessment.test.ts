import { describe, expect, it } from 'vitest'

import SECURITY from '../../../supabase/migrations/0043_security_closure.sql?raw'
import CLAIMS from '../../../supabase/migrations/0032_claims.sql?raw'
import { addDays, claimChecks, claimStages, claimTab, declineGrounds, invoiceReading, withSentence } from './assessment'
import type { AssessmentFacts } from './assessment'
import { mayApprove } from './machine'
import type { ClaimInvoiceCoverage } from './types'

const line = (over: Partial<ClaimInvoiceCoverage> = {}) =>
  ({
    claimable_amount: 100,
    disputed_amount: 0,
    effective_verdict: 'covered',
    effective_covered_amount: 100,
    system_reasons: ['covered_by_limit'],
    is_overridden: false,
    ...over,
  }) as ClaimInvoiceCoverage

const facts = (over: Partial<AssessmentFacts> = {}, claim: Partial<AssessmentFacts['claim']> = {}): AssessmentFacts => ({
  claim: {
    cause_of_loss: 'protracted_default',
    overdue_notification_id: 'n',
    noa_reported_late: false,
    noa_days_late: null,
    eligible_from: '2026-10-10',
    filed_at: '2026-10-11T12:00:00Z',
    ...claim,
  },
  lines: [line()],
  missing: [],
  trace: { covered_amount: 100, nql_amount: 50, nql_met: true },
  today: '2026-12-24',
  ...over,
})
const states = (f: AssessmentFacts) => Object.fromEntries(claimChecks(f).map((c) => [c.key, `${c.state}:${c.say}`]))

describe('the checks a claim stands on', () => {
  it('a clean claim passes all of them and shows no others', () => {
    expect(states(facts())).toEqual({
      notification: 'ok:inTime',
      waiting: 'ok:over',
      documents: 'ok:complete',
      coverage: 'ok:full',
      threshold: 'ok:met',
    })
  })

  it('names what takes cover away', () => {
    expect(states(facts({}, { noa_reported_late: true, noa_days_late: 4 })).notification).toBe('fail:late')
    expect(states(facts({}, { overdue_notification_id: null })).notification).toBe('fail:missing')
    expect(states(facts({}, { overdue_notification_id: null, cause_of_loss: 'insolvency' })).notification).toBe(
      'ok:notNeeded',
    )
    expect(states(facts({ missing: ['dunning'] })).documents).toBe('fail:missing')
    expect(states(facts({ trace: { covered_amount: 40, nql_amount: 50, nql_met: false } })).threshold).toBe('fail:below')
  })

  it('judges the waiting period on the day of filing, a draft on today', () => {
    expect(states(facts({}, { filed_at: '2026-10-09T12:00:00Z' })).waiting).toBe('fail:running')
    expect(states(facts({ today: '2026-10-10' }, { filed_at: null })).waiting).toBe('ok:over')
    expect(states(facts({}, { eligible_from: null })).waiting).toBe('ok:waived')
  })

  it('waits rather than guesses before coverage is verified', () => {
    const f = facts({ lines: [line({ effective_verdict: null, effective_covered_amount: null })] })
    expect(states(f).coverage).toBe('todo:unverified')
    expect(states(f).threshold).toBeUndefined()
    expect(states(facts({ missing: null })).documents).toBe('todo:unknown')
    expect(states(facts({ lines: [], trace: null })).coverage).toBe('todo:noInvoices')
  })

  it('a dispute and a changed verdict are shown when there is one', () => {
    const s = states(facts({ lines: [line({ disputed_amount: 5, is_overridden: true, effective_covered_amount: 60 })] }))
    expect(s.dispute).toBe('warn:disputed')
    expect(s.override).toBe('warn:changed')
    expect(s.coverage).toBe('warn:partial')
  })
})

describe('the stages', () => {
  it('a refused claim has no payment ahead of it', () => {
    expect(claimStages({ status: 'declined', approved_indemnity: null }).steps).not.toContain('settlement')
    expect(claimStages({ status: 'closed', approved_indemnity: null }).steps).not.toContain('settlement')
    const paid = claimStages({ status: 'closed', approved_indemnity: 10 })
    expect(paid.current).toBe(paid.steps.length)
  })
  it('waiting for the policyholder is marked', () => {
    expect(claimStages({ status: 'info_requested', approved_indemnity: null })).toMatchObject({ current: 1, attention: true })
    expect(claimStages({ status: 'approved', approved_indemnity: 10 }).current).toBe(3)
  })
})

describe('approval', () => {
  it('is offered from assessment only — the machine has no other way in', () => {
    expect(SECURITY).toContain(
      "when v_from = 'under_assessment'   and p_to in ('info_requested', 'approved', 'partially_approved', 'declined') then true",
    )
    expect(SECURITY).toContain("when v_from = 'info_requested'     and p_to in ('under_assessment', 'declined', 'withdrawn') then true")
    expect(mayApprove(['claims'], 'under_assessment')).toBe(true)
    expect(mayApprove(['claims'], 'info_requested')).toBe(false)
    expect(mayApprove(['claims'], 'submitted')).toBe(false)
    expect(mayApprove(['sales'], 'under_assessment')).toBe(false)
  })
})

describe('texts with one press', () => {
  it('a refusal offers the breaches found, once, and the threshold', () => {
    const f = facts({
      lines: [line({ system_reasons: ['noa_late', 'limit_exceeded'] }), line({ system_reasons: ['noa_late'] })],
      trace: { covered_amount: 1, nql_amount: 50, nql_met: false },
    })
    expect(declineGrounds(f.lines, claimChecks(f))).toEqual(['noa_late', 'belowNql'])
  })
  it('adds a sentence once and keeps what was typed', () => {
    expect(withSentence('', 'A')).toBe('A')
    expect(withSentence('mine ', 'A')).toBe('mine\nA')
    expect(withSentence('mine\nA', 'A')).toBe('mine\nA')
  })
})

describe('the invoice form', () => {
  const policy = { max_payment_terms_days: 90, inception_date: '2026-01-01', expiry_date: '2026-12-31' }
  const draft = {
    invoice_number: 'A-1',
    invoice_date: '2026-06-01',
    shipment_date: '2026-06-01',
    due_date: '2026-07-31',
    amount: '100',
    paid_amount: '20',
    disputed_amount: '',
  }
  it('counts terms as the database does', () => {
    expect(CLAIMS).toContain('payment_terms_days int generated always as ((due_date - invoice_date)) stored')
    expect(invoiceReading(draft, policy)).toMatchObject({ ready: true, claimable: 80, terms: 60, error: null, warnings: [] })
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01')
  })
  it('refuses what the database refuses and warns of what costs cover', () => {
    expect(invoiceReading({ ...draft, due_date: '2026-05-01' }, policy).error).toBe('dates')
    expect(invoiceReading({ ...draft, disputed_amount: '90' }, policy)).toMatchObject({ error: 'split', ready: false })
    expect(invoiceReading({ ...draft, due_date: '2026-08-31' }, policy).warnings).toEqual(['terms'])
    expect(invoiceReading({ ...draft, shipment_date: '2027-01-01' }, policy).warnings).toEqual(['after'])
  })
})

it('links to the three former tabs land on the working screen', () => {
  for (const old of ['overview', 'invoices', 'indemnity', null, 'nonsense']) expect(claimTab(old)).toBe('assessment')
  expect(claimTab('money')).toBe('money')
})
