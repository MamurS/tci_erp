/** A payment on the account of a policyholder under sanctions (0148): both
 * directors allow it, each once, for one exact amount. The database decides;
 * this says who still has to answer and what a person may do. */

import type { UserRole } from '../../lib/roles'

export const PERMIT_ROLES = ['general_director', 'finance_director'] as const
export type PermitRole = (typeof PERMIT_ROLES)[number]

export const PERMIT_STATUSES = ['requested', 'approved', 'refused', 'cancelled', 'used'] as const
export type PermitStatus = (typeof PERMIT_STATUSES)[number]

export interface PermitAnswer {
  role: PermitRole
  user_id: string
  person: string | null
  allowed: boolean
  reason: string
  answered_at: string
}

export interface PermitFlag {
  regime: string
  source: string
  reference: string | null
  effective_from: string
  scope: 'entity' | 'country'
}

export interface Permit {
  id: string
  kind: 'claim' | 'premium_refund'
  claim_id: string | null
  claim_number: string | null
  policy_id: string
  policy_number: string
  entity_id: string
  entity_name: string
  block: 'company' | 'country'
  amount: number
  currency_code: string
  reason: string
  requested_by: string
  requester: string | null
  requested_at: string
  status: PermitStatus
  closed_at: string | null
  flags: PermitFlag[]
  answers: PermitAnswer[]
}

/** May money go out on this policyholder's account at all? */
export interface Clearance {
  block: 'company' | 'country' | null
  /** A possible sanctions match nobody has reviewed: no permit lifts that. */
  pending: boolean
  entity_id: string
  open: Permit | null
}

export type ClearanceState = 'clear' | 'pending' | 'needed' | 'asked' | 'allowed'

export function clearanceState(c: Clearance): ClearanceState {
  if (c.pending) return 'pending'
  if (!c.block) return 'clear'
  if (!c.open) return 'needed'
  return c.open.status === 'approved' ? 'allowed' : 'asked'
}

/** The role in which this person still has to answer, or why they cannot. */
export function answerAs(
  permit: Permit,
  roles: readonly UserRole[],
  userId: string | null,
): { role: PermitRole } | { blocked: 'ownRequest' | 'otherRole' } | null {
  const role = PERMIT_ROLES.find((r) => roles.includes(r))
  if (!role || permit.status !== 'requested' || permit.answers.some((a) => a.role === role)) return null
  if (permit.requested_by === userId) return { blocked: 'ownRequest' }
  if (permit.answers.some((a) => a.user_id === userId)) return { blocked: 'otherRole' }
  return { role }
}

export function mayCancel(permit: Permit, roles: readonly UserRole[]): boolean {
  return permit.closed_at === null && roles.includes(permit.kind === 'claim' ? 'claims' : 'commercial_underwriter')
}

export const isOpenPermit = (p: Permit) => p.closed_at === null

/** Open ones waiting for this person first, then the other open ones. */
export function openFirst(permits: readonly Permit[], roles: readonly UserRole[], userId: string | null): Permit[] {
  const mine = (p: Permit) => {
    const a = answerAs(p, roles, userId)
    return a !== null && 'role' in a ? 0 : 1
  }
  return permits
    .filter(isOpenPermit)
    .sort((a, b) => mine(a) - mine(b) || a.requested_at.localeCompare(b.requested_at))
}
