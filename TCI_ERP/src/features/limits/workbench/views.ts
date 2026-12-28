/**
 * The views of «Кредитные лимиты» and their ?view= values. The section is the
 * credit underwriter's workbench; everyone else who may open /limits (sales,
 * commercial underwriting) gets the decision queue and the in-force register
 * only — the rest is credit underwriting's own work. The credit analyst
 * watches the book their ratings stand behind; rating itself and the ADTs are
 * a section of their own since 0122 (features/ratings).
 */

import { hasRole } from '../../../lib/roles'
import type { UserRole } from '../../../lib/roles'

export const LIMIT_VIEWS = [
  'overview',
  'queue',
  'inforce',
  // What the buyers owe today (0135)
  'debt',
  // Early warning (0132): buyers under cover that got worse
  'signals',
  'monitoring',
  'groups',
  // Auto decisions (0061): the report of every ADT decision — the credit
  // desk's own, like everything but the queue and the register.
  'auto',
  'authority',
] as const
export type LimitView = (typeof LIMIT_VIEWS)[number]

const SHARED_VIEWS: readonly LimitView[] = ['queue', 'inforce', 'debt']

const ANALYST_VIEWS: readonly LimitView[] = ['signals', 'monitoring', 'inforce', 'debt', 'groups']

/** Credit underwriting and admin see the whole workbench. */
export function isCreditDesk(roles: readonly UserRole[]): boolean {
  return hasRole(roles, 'admin', 'credit_underwriter')
}

export function limitViewsFor(roles: readonly UserRole[]): readonly LimitView[] {
  // Whoever has «Кредитные рейтинги» reads the auto decisions there.
  if (isCreditDesk(roles)) {
    return hasRole(roles, 'admin', 'credit_analyst') ? LIMIT_VIEWS.filter((k) => k !== 'auto') : LIMIT_VIEWS
  }
  if (hasRole(roles, 'credit_analyst')) return ANALYST_VIEWS
  return SHARED_VIEWS
}

/**
 * The view to show. A known view the roles may see wins; an old
 * `/limits?tab=…` link (the dashboard's escalation signal) opens the queue;
 * otherwise the first view: the overview for the credit desk, the queue for
 * everyone else.
 */
export function parseLimitView(
  view: string | null | undefined,
  tab: string | null | undefined,
  roles: readonly UserRole[],
): LimitView {
  const available = limitViewsFor(roles)
  if ((available as readonly string[]).includes(view ?? '')) return view as LimitView
  if (tab && available.includes('queue')) return 'queue'
  return available[0]
}

/** Views that moved to «Кредитные рейтинги» (0122): an old link still lands. */
export function movedToRatings(view: string | null, roles: readonly UserRole[]): string | null {
  if (!hasRole(roles, 'admin', 'credit_analyst')) return null
  return view === 'ratings' ? '/ratings' : view === 'auto' ? '/ratings?view=auto' : null
}

/** Where the old «Портфель лимитов» address now lives. */
export const LEGACY_LIMIT_VIEW_PATHS: Record<string, string> = {
  '/portfolio/credit': '/limits?view=overview',
}
