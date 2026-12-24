/** What each role's dashboard lists, decided in one pure place: which rows of
 * a queue are this desk's, and which come first. The queries and the panels
 * are in RoleBoard.tsx; the counts above them in roleFigures.ts. */

import { deadlineOn, byDeadline } from '../features/limits/deadline'
import type { DeadlineState } from '../features/limits/deadline'
import { REVIEW_WINDOW_DAYS } from '../features/limits/workbench/model'
import { ratingDeteriorated, reviewsDueOrOverdue } from '../features/limits/workbench/model'
import type { QueueRow } from '../features/limits/workbench/types'
import { expiringWithin, inForce, num } from '../features/portfolio/aggregate'
import type { CreditPortfolioRow, PolicyPortfolioRow } from '../features/portfolio/aggregate'
import { INSURANCE_REQUEST_STATUSES } from '../features/requests/types'
import type { InsuranceRequestStatus } from '../features/requests/types'
import { isTerminal } from '../features/requests/machine'
import { CLAIM_STATUSES } from '../features/claims/types'
import type { ClaimStatus } from '../features/claims/types'
import { isOpen as claimIsOpen } from '../features/claims/machine'
import type { FreshnessRow } from '../features/data/types'
import { RENEWAL_WINDOW_DAYS } from './roleFigures'

/** Rows a panel shows; the rest is a link to the screen it comes from. */
export const PANEL_ROWS = 5

const byDate = (a: string | null, b: string | null) =>
  a === b ? 0 : a === null ? 1 : b === null ? -1 : a.localeCompare(b)

// Credit underwriting -------------------------------------------------------

/** Requests this underwriter may decide now, closest deadline first. */
export function requestsToDecide(rows: readonly QueueRow[]): QueueRow[] {
  return rows
    .filter((r) => r.status !== 'information_gathering' && !r.own_request)
    .sort((a, b) => byDeadline(a, b) || byDate(a.submitted_at, b.submitted_at))
}

export function requestDeadline(row: QueueRow, today: string): DeadlineState | null {
  return deadlineOn(row.decision_due_on, today)?.state ?? null
}

export type WatchReason = 'reviewOverdue' | 'worse' | 'reviewSoon'
const WATCH_ORDER: readonly WatchReason[] = ['reviewOverdue', 'worse', 'reviewSoon']

/** Limits in force to look at again, each once, under its weightiest reason. */
export function limitsToWatch(rows: readonly CreditPortfolioRow[]): { row: CreditPortfolioRow; reason: WatchReason }[] {
  const worse = new Set(ratingDeteriorated(rows).map((r) => r.decision_id))
  const due = new Set(reviewsDueOrOverdue(rows, REVIEW_WINDOW_DAYS).map((r) => r.decision_id))
  return rows
    .flatMap((row) => {
      const reason: WatchReason | null =
        due.has(row.decision_id) && (row.days_to_review ?? 0) < 0
          ? 'reviewOverdue'
          : worse.has(row.decision_id)
            ? 'worse'
            : due.has(row.decision_id)
              ? 'reviewSoon'
              : null
      return reason ? [{ row, reason }] : []
    })
    .sort(
      (a, b) =>
        WATCH_ORDER.indexOf(a.reason) - WATCH_ORDER.indexOf(b.reason) ||
        (a.row.days_to_review ?? Infinity) - (b.row.days_to_review ?? Infinity) ||
        a.row.buyer_name.localeCompare(b.row.buyer_name),
    )
}

// Credit analysis -----------------------------------------------------------

interface SectorState {
  analyst_id: string | null
  grade: string | null
  stale: boolean
  overdue: boolean
  pending: boolean
  buyers_with_limits: number
}
export type SectorReason = 'ungraded' | 'overdue' | 'stale' | 'pending'

export function sectorReason(s: SectorState): SectorReason | null {
  if (s.pending) return 'pending'
  if (s.grade === null) return 'ungraded'
  if (s.overdue) return 'overdue'
  return s.stale ? 'stale' : null
}

/** Sectors that need a review: mine first, then by the buyers they carry. */
export function sectorsToReview<T extends SectorState>(rows: readonly T[], me: string | undefined): T[] {
  const mine = (r: T) => Number(me !== undefined && r.analyst_id === me)
  return rows
    .filter((r) => sectorReason(r) !== null)
    .sort((a, b) => mine(b) - mine(a) || b.buyers_with_limits - a.buyers_with_limits)
}

// Commercial underwriting and sales -----------------------------------------

export function policiesToRenew(rows: readonly PolicyPortfolioRow[]): PolicyPortfolioRow[] {
  return expiringWithin(rows, RENEWAL_WINDOW_DAYS)
}

/** Policies with premium past due, the largest share of their premium first:
 * amounts in different currencies are never compared. */
export function premiumPastDue(rows: readonly PolicyPortfolioRow[]): PolicyPortfolioRow[] {
  const share = (r: PolicyPortfolioRow) => (num(r.premium_overdue) ?? 0) / Math.max(num(r.premium_base) ?? 0, 1)
  return rows.filter((r) => inForce(r) && (num(r.premium_overdue) ?? 0) > 0).sort((a, b) => share(b) - share(a))
}

export interface StageRow<K extends string> {
  key: K
  count: number
}

/** Live submissions per stage, in the order of the pipeline, zero included. */
export function submissionStages(
  rows: readonly { status: InsuranceRequestStatus }[],
): StageRow<InsuranceRequestStatus>[] {
  return INSURANCE_REQUEST_STATUSES.filter((s) => !isTerminal(s)).map((key) => ({
    key,
    count: rows.filter((r) => r.status === key).length,
  }))
}

/** Submissions standing in the given stages, the one untouched longest first. */
export function submissionsAt<T extends { status: InsuranceRequestStatus; updated_at: string }>(
  rows: readonly T[],
  stages: readonly InsuranceRequestStatus[],
): T[] {
  return rows.filter((r) => stages.includes(r.status)).sort((a, b) => a.updated_at.localeCompare(b.updated_at))
}

/** Offers the client has not answered, the soonest to expire first; the ones
 * already expired lead, because nobody can accept them. */
export function offersWaiting<T extends { effective_status: string; valid_until: string }>(rows: readonly T[]): T[] {
  return rows
    .filter((o) => ['published', 'viewed', 'expired', 'changes_requested'].includes(o.effective_status))
    .sort((a, b) => a.valid_until.localeCompare(b.valid_until))
}

// Claims --------------------------------------------------------------------

/** Open claims per stage, in the order a claim goes through them. */
export function claimStages(rows: readonly { status: ClaimStatus }[]): StageRow<ClaimStatus>[] {
  return CLAIM_STATUSES.filter(claimIsOpen).map((key) => ({
    key,
    count: rows.filter((r) => r.status === key).length,
  }))
}

/** What waits for the claims desk itself: to assess or to pay. A draft and a
 * claim waiting for information are the policyholder's to move. */
export function claimsToWork<T extends { status: ClaimStatus; filed_at: string | null }>(rows: readonly T[]): T[] {
  return rows
    .filter((c) => ['submitted', 'under_assessment', 'approved', 'partially_approved'].includes(c.status))
    .sort((a, b) => byDate(a.filed_at, b.filed_at))
}

/** Unpaid overdue accounts, the longest past due first: the next claims. */
export function overduesLongest<T extends { status: string; days_past_due: number }>(rows: readonly T[]): T[] {
  return rows.filter((n) => n.status === 'open').sort((a, b) => b.days_past_due - a.days_past_due)
}

// Data management -----------------------------------------------------------

/** Open data requests: mine, then nobody's, then colleagues'; oldest first. */
export function dataRequestsToWork<T extends { status: string; assigned_to: string | null; created_at: string }>(
  rows: readonly T[],
  me: string | undefined,
): T[] {
  const rank = (r: T) => (r.assigned_to === null ? 1 : r.assigned_to === me ? 0 : 2)
  return rows
    .filter((r) => r.status === 'new' || r.status === 'in_progress')
    .sort((a, b) => rank(a) - rank(b) || a.created_at.localeCompare(b.created_at))
}

/** Limit requests held until the buyer's data is complete, longest first. */
export function limitsWaitingForData(rows: readonly QueueRow[]): QueueRow[] {
  return rows
    .filter((r) => r.status === 'information_gathering')
    .sort((a, b) => byDate(a.submitted_at, b.submitted_at))
}

/** Companies to complete: blockers first, as the view orders its reasons. */
export function staleData(rows: readonly FreshnessRow[]): FreshnessRow[] {
  const order = ['no_statements', 'stale_statements', 'missing_registry']
  return [...rows].sort((a, b) => order.indexOf(a.reason) - order.indexOf(b.reason) || a.name.localeCompare(b.name))
}

// Administration ------------------------------------------------------------

/** A rate older than this makes authorities and exposures wrong. */
export const FX_STALE_DAYS = 7

export type SourceState = 'missing' | 'stale' | 'current'

export function fxState(latest: string | null, today: string): SourceState {
  if (!latest) return 'missing'
  return (Date.parse(today) - Date.parse(latest)) / 86_400_000 > FX_STALE_DAYS ? 'stale' : 'current'
}

interface AccountRow {
  user_id: string
  roles: readonly string[]
  disabled: boolean
}

/** Accounts for admin to look at. An account without a second factor counts
 * only when it is an administrator's: for the others it is still optional. */
export function accountFigures(
  users: readonly AccountRow[],
  security: readonly { user_id: string; mfa_factors: number; locked: boolean }[],
) {
  const active = users.filter((u) => !u.disabled)
  const byId = new Map(security.map((s) => [s.user_id, s]))
  return {
    active: active.length,
    disabled: users.length - active.length,
    noRole: active.filter((u) => u.roles.length === 0).length,
    locked: security.filter((s) => s.locked).length,
    adminsNoMfa: active.filter((u) => u.roles.includes('admin') && (byId.get(u.user_id)?.mfa_factors ?? 0) === 0).length,
  }
}

/** Active accounts per role; a person with two roles counts in both. */
export function usersByRole<R extends string>(users: readonly AccountRow[], roles: readonly R[]): StageRow<R>[] {
  const active = users.filter((u) => !u.disabled)
  return roles.map((key) => ({ key, count: active.filter((u) => u.roles.includes(key)).length }))
}
