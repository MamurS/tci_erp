/**
 * Role workspaces («рабочие пространства»): how the sidebar groups the
 * screens. Each department role has its own workspace; a person sees the
 * workspaces of the roles they hold and switches between them at the top of
 * the sidebar. The shared tools — dashboard, agenda, the company registry —
 * are in every workspace.
 *
 * Since 0063 a workspace IS a role: the person ACTS in the role of the active
 * workspace (tci.set_acting_role), and the database answers every gate for
 * that role only. Switching the workspace switches the acting role; opening a
 * page never switches it silently. What the acting role may OPEN is still
 * navigation.ts (the route guard) and, behind it, the database.
 */

import { effectiveRoles } from '../../lib/roleGrouping'
import type { RoleGrouping } from '../../lib/roleGrouping'
import type { UserRole } from '../../lib/roles'
import { navItemsForRoles } from './navigation'
import type { NavItem } from './navigation'

export type WorkspaceKey = 'creditDesk' | 'underwriting' | 'commercial' | 'credit' | 'analysis' | 'sales' | 'claims' | 'data' | 'general' | 'finance' | 'admin'

export interface Workspace {
  key: WorkspaceKey
  /** The role a person acts in while this workspace is active. */
  role: UserRole
  /** Navigation keys in display order; the first allowed one is its home. */
  items: readonly string[]
}

/** The one workspace of people who do several underwriting jobs (0122). */
const JOINED: Record<Exclude<RoleGrouping, 'separate'>, Omit<Workspace, 'role'>> = {
  credit: {
    key: 'creditDesk',
    items: ['ratings', 'limits', 'sectors', 'requests', 'overdues', 'declarations', 'claims', 'reinsurance', 'reserves'],
  },
  underwriting: {
    key: 'underwriting',
    items: ['requests', 'ratings', 'limits', 'policies', 'premium', 'sectors', 'declarations', 'overdues', 'claims', 'permits', 'reinsurance', 'reserves'],
  },
}

/** In every workspace, above its own tools. Sanctions (0091): every role
 * checks a name and reads the matches. Help: the user guide. */
export const COMMON_ITEMS: readonly string[] = ['dashboard', 'agenda', 'entities', 'sanctions', 'help']

export const WORKSPACES: readonly Workspace[] = [
  {
    key: 'commercial',
    role: 'commercial_underwriter',
    items: ['policies', 'requests', 'premium', 'limits', 'declarations', 'overdues', 'claims', 'permits', 'reinsurance', 'reserves'],
  },
  {
    key: 'credit',
    role: 'credit_underwriter',
    items: ['limits', 'sectors', 'requests', 'overdues', 'declarations', 'claims', 'reinsurance', 'reserves'],
  },
  // «Кредитный анализ»: the ratings and the ADTs first (0122), sector grades
  // and country risk, then the book of limits they stand behind — never the
  // decision queue.
  { key: 'analysis', role: 'credit_analyst', items: ['ratings', 'sectors', 'limits'] },
  {
    key: 'sales',
    role: 'sales',
    items: ['requests', 'policies', 'premium', 'limits', 'declarations', 'overdues'],
  },
  { key: 'claims', role: 'claims', items: ['claims', 'overdues', 'permits', 'reinsurance', 'reserves'] },
  { key: 'data', role: 'information_manager', items: ['data'] },
  // The two directors (0147): payments waiting for their word, and what they
  // need to read before giving it.
  { key: 'general', role: 'general_director', items: ['permits', 'claims', 'overdues', 'policies'] },
  { key: 'finance', role: 'finance_director', items: ['permits', 'claims', 'overdues', 'policies'] },
  // Admin is a technical role since 0063 — it decides nothing — but still
  // opens the business registers to look after the data, read-only there.
  {
    key: 'admin',
    role: 'admin',
    items: ['admin', 'policies', 'premium', 'requests', 'ratings', 'limits', 'sectors', 'declarations', 'overdues', 'claims', 'permits', 'reinsurance', 'reserves', 'data'],
  },
]

export const WORKSPACE_KEY = 'tci-erp-workspace'

/** Remember the workspace chosen in this browser (a convenience: the acting
 * role at the next sign-in starts from it). */
export function rememberWorkspace(key: WorkspaceKey): void {
  try {
    window.localStorage.setItem(WORKSPACE_KEY, key)
  } catch {
    // a per-browser convenience; nothing to do when storage is blocked
  }
}

/** The workspaces a person can switch between — one per role held, the roles
 * of a joined group sharing one (0122) — in display order. */
export function availableWorkspaces(
  heldRoles: readonly UserRole[],
  grouping: RoleGrouping = 'separate',
): readonly Workspace[] {
  const own = WORKSPACES.filter((w) => heldRoles.includes(w.role))
  if (grouping === 'separate') return own
  const inGroup = own.filter((w) => effectiveRoles(heldRoles, w.role, grouping).length > 1)
  if (!inGroup.length) return own
  const joined = { ...JOINED[grouping], role: inGroup[0].role }
  return own.flatMap((w) => (w === inGroup[0] ? [joined] : inGroup.includes(w) ? [] : [w]))
}

/** The workspace of an acting role (null for a client, or no role). */
export function currentWorkspace(
  heldRoles: readonly UserRole[],
  actingRole: UserRole | null,
  grouping: RoleGrouping = 'separate',
): Workspace | null {
  if (!actingRole) return null
  const acting = effectiveRoles(heldRoles, actingRole, grouping)
  return availableWorkspaces(heldRoles, grouping).find((w) => acting.includes(w.role)) ?? null
}

/** The shared items and the workspace's own, each limited to what the roles may open. */
export function workspaceNav(
  roles: readonly UserRole[],
  workspace: Workspace | null,
): { common: readonly NavItem[]; own: readonly NavItem[] } {
  const allowed = navItemsForRoles(roles)
  const byKey = new Map(allowed.map((i) => [i.key, i]))
  const pick = (keys: readonly string[]) =>
    keys.map((k) => byKey.get(k)).filter((i): i is NavItem => i !== undefined)
  return { common: pick(COMMON_ITEMS), own: workspace ? pick(workspace.items) : [] }
}

/** Where switching to a workspace lands: its first tool the roles may open. */
export function workspaceHome(roles: readonly UserRole[], workspace: Workspace): string {
  return workspaceNav(roles, workspace).own[0]?.path ?? '/'
}

/**
 * The role to act in when a session starts and the server has none for it:
 * the remembered workspace's role while it is still held, otherwise the first
 * workspace's, otherwise the only role (a client). Null without a role.
 */
export function initialActingRole(
  heldRoles: readonly UserRole[],
  storedWorkspace: string | null | undefined,
  grouping: RoleGrouping = 'separate',
): UserRole | null {
  const available = availableWorkspaces(heldRoles, grouping)
  const remembered = available.find((w) => w.key === storedWorkspace)
  return (remembered ?? available[0])?.role ?? heldRoles[0] ?? null
}
