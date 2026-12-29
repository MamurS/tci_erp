/** The rule of the automatic sign-out (migration 0150), without a browser:
 * how long a window may stand without work, when it warns, when it ends.
 * The database closes such a session by itself as well; this is the part the
 * person sees. */

/** Mirrors tci.idle_logout_choices() (contract-tested). */
export const IDLE_CHOICES = [5, 10, 15, 20, 30, 45, 60, 120] as const
export const IDLE_DEFAULT_MAX = 30
/** The warning comes this long before the end. */
export const IDLE_WARNING_MS = 60_000
/** Work is reported to the database at most this often. */
export const IDLE_REPORT_MS = 60_000

export interface IdleLimits {
  /** What holds for this person: their own time, never above the maximum. */
  minutes: number
  /** Their own choice; null = as for everybody. */
  own: number | null
  max: number
}

export const IDLE_FALLBACK: IdleLimits = { minutes: IDLE_DEFAULT_MAX, own: null, max: IDLE_DEFAULT_MAX }

const isMinutes = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0

export function parseIdleLimits(raw: unknown): IdleLimits {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const max = isMinutes(r.max) ? r.max : IDLE_DEFAULT_MAX
  const own = isMinutes(r.own) ? r.own : null
  return { max, own, minutes: Math.min(max, own ?? max) }
}

/** The times a person may choose under this maximum. */
export const choicesWithin = (max: number): number[] => IDLE_CHOICES.filter((m) => m <= max)

export type IdlePhase = { kind: 'working' } | { kind: 'warning'; seconds: number } | { kind: 'ended' }

export function idlePhase(lastWork: number, now: number, minutes: number): IdlePhase {
  const left = lastWork + minutes * 60_000 - now
  if (left <= 0) return { kind: 'ended' }
  if (left <= IDLE_WARNING_MS) return { kind: 'warning', seconds: Math.ceil(left / 1000) }
  return { kind: 'working' }
}
