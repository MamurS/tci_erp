/**
 * How the underwriting jobs are divided (migration 0122) — a pure mirror of
 * tci.role_group and tci.effective_roles. Apart, a person acts in one role at
 * a time; in a joined group they act in ALL the group's roles they hold at
 * once, in one workspace. The database decides; the screens follow.
 */

import type { UserRole } from './roles'

export const ROLE_GROUPINGS = ['separate', 'credit', 'underwriting'] as const
export type RoleGrouping = (typeof ROLE_GROUPINGS)[number]

const GROUPS: Record<RoleGrouping, readonly UserRole[]> = {
  separate: [],
  credit: ['credit_analyst', 'credit_underwriter'],
  underwriting: ['credit_analyst', 'credit_underwriter', 'commercial_underwriter'],
}

export function isRoleGrouping(value: unknown): value is RoleGrouping {
  return typeof value === 'string' && (ROLE_GROUPINGS as readonly string[]).includes(value)
}

export function roleGroup(grouping: RoleGrouping): readonly UserRole[] {
  return GROUPS[grouping]
}

/** What the person acts as: the acting role, or every held role of its group. */
export function effectiveRoles(
  held: readonly UserRole[],
  acting: UserRole | null,
  grouping: RoleGrouping,
): readonly UserRole[] {
  if (!acting) return []
  const group = GROUPS[grouping]
  return group.includes(acting) ? group.filter((r) => held.includes(r)) : [acting]
}

/** One role, several, or none — what the gates below may be asked about. */
export type Acting = UserRole | readonly UserRole[] | null | undefined

export function actsAs(acting: Acting, ...wanted: readonly UserRole[]): boolean {
  if (!acting) return false
  return typeof acting === 'string' ? wanted.includes(acting) : acting.some((r) => wanted.includes(r))
}

/** Who admin may complete when joining: people already in the group who lack
 * one of its roles. */
export function missingRoles(held: readonly UserRole[], grouping: RoleGrouping): UserRole[] {
  const group = GROUPS[grouping]
  return group.some((r) => held.includes(r)) ? group.filter((r) => !held.includes(r)) : []
}
