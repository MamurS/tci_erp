/** The dashboard's key figures per role, computed in one pure place: each
 * department sees the numbers it works, not the same five for everyone
 * (audit 2026-12). The queries and tiles are in RoleKpis.tsx. */

import type { EntityRequest, FreshnessRow } from '../features/data/types'
import { reviewsDueOrOverdue, ratingDeteriorated, REVIEW_WINDOW_DAYS, uzsTotal } from '../features/limits/workbench/model'
import type { QueueRow } from '../features/limits/workbench/types'
import { deadlineOn } from '../features/limits/deadline'
import { requestAgeDays } from '../features/limits/machine'
import { todayIso } from '../components/ui/dateEntry'
import { inForce, num } from '../features/portfolio/aggregate'
import type { CreditPortfolioRow, PolicyPortfolioRow } from '../features/portfolio/aggregate'
import { isTerminal, owningRole } from '../features/requests/machine'
import type { InsuranceRequestStatus } from '../features/requests/types'

/** Requests waiting for a credit decision: not the ones still gathering the
 * buyer's data, nor the caller's own (four eyes, 0063). */
export function creditQueueFigures(rows: readonly QueueRow[], nowIso: string) {
  const waiting = rows.filter((r) => r.status !== 'information_gathering' && !r.own_request)
  const ages = waiting.map((r) => requestAgeDays(r.submitted_at, nowIso)).filter((d): d is number => d !== null)
  const { uzs, missing } = uzsTotal(waiting)
  return {
    waiting: waiting.length,
    uzs,
    missingRates: missing,
    late: waiting.filter((r) => deadlineOn(r.decision_due_on, todayIso(new Date(nowIso)))?.state === 'overdue').length,
    oldestDays: ages.length > 0 ? Math.max(...ages) : null,
    gathering: rows.filter((r) => r.status === 'information_gathering').length,
  }
}

export function creditBookFigures(rows: readonly CreditPortfolioRow[]) {
  const reviews = reviewsDueOrOverdue(rows, REVIEW_WINDOW_DAYS)
  return {
    reviews: reviews.length,
    reviewsOverdue: reviews.filter((r) => (r.days_to_review ?? 0) < 0).length,
    deteriorated: new Set(ratingDeteriorated(rows).map((r) => r.buyer_entity_id)).size,
  }
}

/** How far ahead a renewal is worked. */
export const RENEWAL_WINDOW_DAYS = 90

export function policyBookFigures(rows: readonly PolicyPortfolioRow[]) {
  const live = rows.filter(inForce)
  return {
    active: live.length,
    expiring: live.filter((r) => r.days_to_expiry >= 0 && r.days_to_expiry <= RENEWAL_WINDOW_DAYS).length,
    premiumOverdue: live.filter((r) => (num(r.premium_overdue) ?? 0) > 0).length,
  }
}

export function submissionFigures(rows: readonly { status: InsuranceRequestStatus }[]) {
  const live = rows.filter((r) => !isTerminal(r.status))
  return {
    live: live.length,
    withSales: live.filter((r) => owningRole(r.status) === 'sales').length,
    withClient: live.filter((r) => owningRole(r.status) === 'client').length,
  }
}

export function dataFigures(
  requests: readonly Pick<EntityRequest, 'status' | 'assigned_to'>[],
  freshness: readonly Pick<FreshnessRow, 'reason'>[],
  me: string | undefined,
) {
  const open = requests.filter((r) => r.status === 'new' || r.status === 'in_progress')
  return {
    open: open.length,
    mine: open.filter((r) => r.assigned_to !== null && r.assigned_to === me).length,
    noStatements: freshness.filter((r) => r.reason === 'no_statements').length,
    stale: freshness.filter((r) => r.reason === 'stale_statements').length,
    registry: freshness.filter((r) => r.reason === 'missing_registry').length,
  }
}
