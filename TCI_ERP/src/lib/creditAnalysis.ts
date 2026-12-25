/**
 * Who may do what in credit work — a pure mirror of tci.has_capability as
 * 0122 leaves it: rating (and the ADT) is the credit analyst's, the limit
 * decision the credit underwriter's. Someone who does both jobs holds both
 * roles, and acts in both once admin joins them (roleGrouping.ts).
 */

import { hasRole } from './roles'
import type { UserRole } from './roles'

export const CREDIT_CAPABILITIES = ['rate', 'confirm_rating', 'decide'] as const
export type CreditCapability = (typeof CREDIT_CAPABILITIES)[number]

export function hasCapability(roles: readonly UserRole[], capability: CreditCapability): boolean {
  return hasRole(roles, capability === 'decide' ? 'credit_underwriter' : 'credit_analyst')
}
