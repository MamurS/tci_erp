/** The claims desk's queue in the order it is worked. */

import type { ClaimStatus } from './types'

const byDate = (a: string | null, b: string | null) =>
  a === b ? 0 : a === null ? 1 : b === null ? -1 : a.localeCompare(b)

/** What waits for the claims desk itself: to assess or to pay. A draft and a
 * claim waiting for information are the policyholder's to move. */
export function claimsToWork<T extends { status: ClaimStatus; filed_at: string | null }>(rows: readonly T[]): T[] {
  return rows
    .filter((c) => ['submitted', 'under_assessment', 'approved', 'partially_approved'].includes(c.status))
    .sort((a, b) => byDate(a.filed_at, b.filed_at))
}
