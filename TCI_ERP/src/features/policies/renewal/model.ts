/** Renewal (migration 0103), pure: when a policy asks for it, what may be
 * done, and the dates a renewal starts with. */

import type { Policy, PolicyStatus } from '../types'

/** tci.workflow_settings.renewal_notice_days' default; the panel appears then. */
export const RENEWAL_NOTICE_DAYS = 60

const DAY = 86_400_000
const at = (iso: string) => Date.parse(`${iso}T00:00:00Z`)
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10)

export function mayRenew(status: PolicyStatus): boolean {
  return status === 'active' || status === 'suspended' || status === 'expired'
}

export function daysToExpiry(expiry: string, today: string): number {
  return Math.round((at(expiry) - at(today)) / DAY)
}

/** The renewal follows without a gap and lasts as long as the policy did: a
 * whole number of months stays one (365 or 366 days), else the same days. */
export function renewalDates(policy: Pick<Policy, 'inception_date' | 'expiry_date'>): { inception: string; expiry: string } {
  const start = at(policy.expiry_date) + DAY
  const from = new Date(at(policy.inception_date))
  const next = new Date(start)
  const months = (next.getUTCFullYear() - from.getUTCFullYear()) * 12 + next.getUTCMonth() - from.getUTCMonth()
  if (months > 0 && next.getUTCDate() === from.getUTCDate()) {
    const end = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + months, next.getUTCDate()))
    return { inception: iso(start), expiry: iso(end.getTime() - DAY) }
  }
  return { inception: iso(start), expiry: iso(start + (at(policy.expiry_date) - at(policy.inception_date))) }
}

/** The first free «…-R1», «…-R2»: a suggestion the underwriter may overwrite. */
export function renewalNumber(number: string, taken: readonly string[]): string {
  const used = new Set(taken)
  const [, stem = number, n = '0'] = /^(.*)-R(\d+)$/.exec(number) ?? []
  for (let i = Number(n) + 1; ; i += 1) {
    const next = `${stem}-R${i}`
    if (!used.has(next)) return next
  }
}

/** A year of cover from its first day: 1 March to 28 (29) February. */
export function yearOfCover(inception: string): string {
  const from = new Date(at(inception))
  return iso(Date.UTC(from.getUTCFullYear() + 1, from.getUTCMonth(), from.getUTCDate()) - DAY)
}
