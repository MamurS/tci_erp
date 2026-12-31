/**
 * What the system would decide on a limit (owner, 2026-12-31) — pure module.
 * The form opens with it and the underwriter corrects, confirms or clears it;
 * authority, sanctions and the group limit are judged as for any decision.
 * It proposes nothing where there is nothing to lean on.
 */

export interface LimitDraftFacts {
  /** Asked for; null when nobody asked (0134). In the policy's currency. */
  requested: number | null
  /** The recommended limit in the same currency; null without one. */
  recommended: number | null
  /** It comes from the former method (limitFacts.ts). */
  outdated: boolean
  /** No cover for a sanctioned party. */
  blocked: boolean
  openOverdues: number
  openClaims: number
}

/** limits.draft.why.<key> */
export type LimitDraftWhy =
  | 'sanctions'
  | 'overdue'
  | 'claims'
  | 'noRecommendation'
  | 'oldMethod'
  | 'notCreditable'
  | 'within'
  | 'above'
  | 'recommended'

export interface LimitDraft {
  outcome: 'approved' | 'partial' | 'declined' | null
  amount: number | null
  why: LimitDraftWhy
}

export function limitDraft(f: LimitDraftFacts): LimitDraft {
  const no = (why: LimitDraftWhy): LimitDraft => ({ outcome: 'declined', amount: null, why })
  if (f.blocked) return no('sanctions')
  if (f.openClaims > 0) return no('claims')
  if (f.openOverdues > 0) return no('overdue')
  if (f.recommended === null) return { outcome: null, amount: null, why: 'noRecommendation' }
  if (f.outdated) return { outcome: null, amount: null, why: 'oldMethod' }
  const recommended = Math.floor(f.recommended)
  if (recommended <= 0) return no('notCreditable')
  if (f.requested === null) return { outcome: 'approved', amount: recommended, why: 'recommended' }
  if (f.requested <= recommended) return { outcome: 'approved', amount: f.requested, why: 'within' }
  return { outcome: 'partial', amount: recommended, why: 'above' }
}

/** Months a drafted limit is valid for. */
export const DRAFT_VALIDITY_MONTHS = 12
