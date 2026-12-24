/** The decision queue in the order it is worked: the dashboard's panel and
 * the stepper on the decision page read the same one. */

import { byDeadline } from '../deadline'
import type { QueueRow } from './types'

const byDate = (a: string | null, b: string | null) =>
  a === b ? 0 : a === null ? 1 : b === null ? -1 : a.localeCompare(b)

/** Requests this underwriter may decide now, closest deadline first. */
export function requestsToDecide(rows: readonly QueueRow[]): QueueRow[] {
  return rows
    .filter((r) => r.status !== 'information_gathering' && !r.own_request)
    .sort((a, b) => byDeadline(a, b) || byDate(a.submitted_at, b.submitted_at))
}
