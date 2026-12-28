/**
 * What waits on the policyholder, derived from their own lists — nothing is
 * stored and nothing is decided here: each entry only leads to the page where
 * the matter is dealt with.
 */

export type TodoKind =
  | 'premiumOverdue'
  | 'claimInfo'
  | 'endorsement'
  | 'premiumStatement'
  | 'submissionAnswer'
  | 'declarationDisputed'
  | 'claimReady'
  | 'debtReport'
  | 'declarationDraft'
  | 'premiumSoon'

export interface PortalTodo {
  id: string
  kind: TodoKind
  to: string
  /** Something is already late, not merely waiting. */
  late: boolean
  params: Record<string, string>
  amount?: number
  currency?: string
  date?: string
}

export interface TodoFacts {
  submissions: readonly { id: string; request_number: string; status: string }[]
  claims: readonly { id: string; claim_number: string; buyer_name: string; status: string }[]
  claimable: readonly {
    noa_id: string
    buyer_name: string
    overdue_amount: number
    currency_code: string
    claimable_from: string
    claimable_now: boolean
    claim_exists: boolean
  }[]
  endorsements: readonly { id: string; endorsement_number: number | string; status: string; effective_date: string }[]
  declarations: readonly {
    id: string
    policy_number: string
    period_start: string
    period_end: string
    status: string
    superseded: boolean
  }[]
  instalments: readonly { id: string; policy_id: string; due_date: string; outstanding: number; overdue: boolean; derived_status: string }[]
  statements: readonly { id: string; statement_number: string; status: string; period_to: string }[]
  debtsDue: readonly { policy_id: string; policy_number: string; date: string }[]
  premiums: readonly { policy_id: string; policy_number: string; currency_code: string }[]
}

/** The order they are listed in: money already late first, drafts last. */
export const TODO_ORDER: readonly TodoKind[] = [
  'premiumOverdue',
  'claimInfo',
  'endorsement',
  'premiumStatement',
  'submissionAnswer',
  'declarationDisputed',
  'claimReady',
  'debtReport',
  'declarationDraft',
  'premiumSoon',
]

/** An instalment is mentioned this many days ahead. */
export const PREMIUM_AHEAD_DAYS = 14

export function portalTodos(facts: TodoFacts, now: Date): PortalTodo[] {
  const horizon = new Date(now.getTime() + PREMIUM_AHEAD_DAYS * 86_400_000).toISOString().slice(0, 10)
  const policy = new Map(facts.premiums.map((p) => [p.policy_id, p]))
  const out: PortalTodo[] = []

  // One line a policy: what is overdue in all, since its oldest instalment.
  for (const [policyId, p] of policy) {
    const open = facts.instalments
      .filter((i) => i.policy_id === policyId && i.derived_status !== 'cancelled' && Number(i.outstanding) > 0)
      .sort((a, b) => a.due_date.localeCompare(b.due_date))
    const late = open.filter((i) => i.overdue)
    const base = { to: '/portal/premium', params: { policy: p.policy_number }, currency: p.currency_code }
    if (late[0]) {
      const amount = Math.round(late.reduce((sum, i) => sum + Number(i.outstanding) * 100, 0)) / 100
      out.push({ ...base, id: `po-${policyId}`, kind: 'premiumOverdue', late: true, amount, date: late[0].due_date })
    }
    const next = open.find((i) => !i.overdue && i.due_date <= horizon)
    if (next) out.push({ ...base, id: `ps-${next.id}`, kind: 'premiumSoon', late: false, amount: Number(next.outstanding), date: next.due_date })
  }
  for (const c of facts.claims)
    if (c.status === 'info_requested')
      out.push({ id: `c-${c.id}`, kind: 'claimInfo', to: '/portal/claims', late: false, params: { number: c.claim_number, buyer: c.buyer_name } })
  for (const e of facts.endorsements)
    if (e.status === 'proposed')
      out.push({ id: `e-${e.id}`, kind: 'endorsement', to: '/portal/policies', late: false, params: { number: String(e.endorsement_number) }, date: e.effective_date })
  for (const s of facts.statements)
    if (s.status === 'issued')
      out.push({ id: `a-${s.id}`, kind: 'premiumStatement', to: `/portal/premium/statements/${s.id}`, late: false, params: { number: s.statement_number }, date: s.period_to })
  for (const s of facts.submissions)
    if (s.status === 'client_review')
      out.push({ id: `s-${s.id}`, kind: 'submissionAnswer', to: '/portal/submissions', late: false, params: { number: s.request_number } })
  for (const d of facts.declarations) {
    if (d.superseded || (d.status !== 'draft' && d.status !== 'disputed')) continue
    out.push({
      id: `d-${d.id}`,
      kind: d.status === 'draft' ? 'declarationDraft' : 'declarationDisputed',
      to: '/portal/declarations',
      late: false,
      params: { policy: d.policy_number },
      date: d.period_end,
    })
  }
  for (const d of facts.debtsDue)
    out.push({ id: `t-${d.policy_id}`, kind: 'debtReport', to: '/portal/debt', late: false, params: { policy: d.policy_number }, date: d.date })
  for (const c of facts.claimable)
    if (c.claimable_now && !c.claim_exists)
      out.push({
        id: `n-${c.noa_id}`,
        kind: 'claimReady',
        to: '/portal/claims',
        late: false,
        params: { buyer: c.buyer_name },
        amount: Number(c.overdue_amount),
        currency: c.currency_code,
        date: c.claimable_from,
      })

  return out.sort(
    (a, b) => TODO_ORDER.indexOf(a.kind) - TODO_ORDER.indexOf(b.kind) || String(a.date ?? '').localeCompare(String(b.date ?? '')),
  )
}
