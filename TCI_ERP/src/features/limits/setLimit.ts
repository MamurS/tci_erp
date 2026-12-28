/**
 * «Задать лимит» (0134) — pure module: what a buyer's limit on one policy is
 * today, and what the amount being typed does to it.
 */

import type { EffectiveLimit, LimitRequestStatus } from './types'

/** Statuses that hold the one place per policy and buyer (0013's index). */
export const OPEN_REQUEST: readonly LimitRequestStatus[] = [
  'draft', 'submitted', 'information_gathering', 'under_review', 'escalated',
]

export type PolicyStanding<P, R> = {
  policy: P
  /** The limit in force, or null: none, refused, revoked or expired. */
  limit: EffectiveLimit | null
  /** Cover refused or withdrawn by a decision still in force. */
  refused: EffectiveLimit | null
  open: R | null
}

/** The active policies this buyer can be covered under, those where something
 * stands already first. The policyholder is not a buyer of its own policy. */
export function standings<
  P extends { id: string; entity_id: string; status: string; policy_number: string },
  R extends { policy_id: string | null; entity_id: string; status: LimitRequestStatus },
>(buyer: string, policies: readonly P[], limits: readonly EffectiveLimit[], requests: readonly R[]): PolicyStanding<P, R>[] {
  return policies
    .filter((p) => p.status === 'active' && p.entity_id !== buyer)
    .map((policy) => {
      const standing = limits.find((l) => l.policy_id === policy.id && l.entity_id === buyer) ?? null
      const covers = standing !== null && (standing.outcome === 'approved' || standing.outcome === 'partial')
      return {
        policy,
        limit: covers ? standing : null,
        refused: covers ? null : standing,
        open: requests.find((r) => r.policy_id === policy.id && r.entity_id === buyer && OPEN_REQUEST.includes(r.status)) ?? null,
      }
    })
    .sort((a, b) => rank(a) - rank(b) || a.policy.policy_number.localeCompare(b.policy.policy_number))
}
const rank = (s: { limit: unknown; open: unknown; refused: unknown }) => (s.limit || s.open ? 0 : s.refused ? 1 : 2)

export type LimitMove = 'set' | 'raise' | 'lower' | 'renew'

/** What the amount does to the limit in force, in one currency. */
export function limitMove(current: number | null, next: number): LimitMove {
  if (current === null) return 'set'
  return next > current ? 'raise' : next < current ? 'lower' : 'renew'
}

/** Amounts offered for one press: the recommended limit, then steps from the
 * limit in force. Whole units, never the limit itself, none twice. */
export function limitChips(current: number | null, recommended: number | null): { key: string; pct?: number; amount: number }[] {
  const out: { key: string; pct?: number; amount: number }[] = []
  const add = (key: string, amount: number, pct?: number) => {
    const whole = Math.round(amount)
    if (whole > 0 && whole !== current && !out.some((o) => o.amount === whole)) out.push({ key, pct, amount: whole })
  }
  if (recommended !== null) add('recommended', recommended)
  if (current !== null) for (const pct of [-50, -25, 25, 50]) add(`pct${pct}`, (current * (100 + pct)) / 100, pct)
  return out
}
