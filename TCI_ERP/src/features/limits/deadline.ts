/** The deadline of a credit limit request (tci.credit_limit_requests.
 * decision_due_on, migration 0105). The database counts the working days and
 * sets the date; the screens only say how it stands today. */

/** workflow_settings.limit_decision_days: its default and its bounds. */
export const LIMIT_DECISION_DAYS = { default: 3, min: 1, max: 30 } as const

export type DeadlineState = 'overdue' | 'today' | 'ahead'

const dayNumber = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000

/** How a deadline stands on a day (both ISO dates); null without one. */
export function deadlineOn(due: string | null | undefined, day: string): { state: DeadlineState; days: number } | null {
  if (!due) return null
  const days = dayNumber(due) - dayNumber(day)
  return { state: days < 0 ? 'overdue' : days === 0 ? 'today' : 'ahead', days: Math.abs(days) }
}

/** Earliest deadline first; requests without one after them, as they came. */
export function byDeadline(
  a: { decision_due_on?: string | null },
  b: { decision_due_on?: string | null },
): number {
  if (!a.decision_due_on || !b.decision_due_on) return Number(!a.decision_due_on) - Number(!b.decision_due_on)
  return a.decision_due_on.localeCompare(b.decision_due_on)
}
