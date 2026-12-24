/** The submission's working screen, pure: its stages, its tabs, and what is
 * ready. The moves themselves are machine.ts (the mirror of the database). */

import { missingTerms } from './bind'
import type { RequiredTerm } from './bind'
import type { InsuranceRequest, InsuranceRequestStatus, RequestBuyerWithRefs } from './types'

export const REQUEST_STAGES = ['filing', 'credit', 'terms', 'client', 'policy'] as const
export type RequestStage = (typeof REQUEST_STAGES)[number]

const STAGE_OF: Record<InsuranceRequestStatus, RequestStage | null> = {
  draft: 'filing',
  submitted: 'filing',
  entity_resolution: 'filing',
  underwriting: 'credit',
  commercial_review: 'terms',
  sales_confirmation: 'client',
  client_review: 'client',
  accepted: 'policy',
  bound: 'policy',
  declined: null,
  withdrawn: null,
}

/** The step the submission is on; past the last one when the policy is
 * issued; null for one that ended without a policy (no line is drawn). */
export function stageIndex(status: InsuranceRequestStatus): number | null {
  const stage = STAGE_OF[status]
  if (stage === null) return null
  return REQUEST_STAGES.indexOf(stage) + (status === 'bound' ? 1 : 0)
}

export const REQUEST_TABS = ['work', 'offer', 'contract', 'history'] as const
export type RequestTab = (typeof REQUEST_TABS)[number]

/** `?tab=` when it names one; a link to the offer (`?focus=offer`) opens its tab. */
export function requestTab(tab: string | null, focus: string | null): RequestTab {
  return REQUEST_TABS.find((k) => k === tab) ?? (focus === 'offer' ? 'offer' : 'work')
}

export interface Readiness {
  buyers: number
  /** Buyers that are a company of the registry. */
  resolved: number
  /** Buyers with a credit decision made inside this submission. */
  decided: number
  missing: RequiredTerm[]
}

export function readiness(
  request: Partial<InsuranceRequest>,
  buyers: readonly Pick<RequestBuyerWithRefs, 'entity_id' | 'resolution_status'>[],
  decidedEntityIds: ReadonlySet<string>,
): Readiness {
  return {
    buyers: buyers.length,
    resolved: buyers.filter((b) => b.entity_id !== null && b.resolution_status !== 'pending_entity').length,
    decided: buyers.filter((b) => b.entity_id !== null && decidedEntityIds.has(b.entity_id)).length,
    missing: missingTerms(request),
  }
}

/** The next number of this year's series («TCI-2026-0014»), read from the
 * numbers in use; empty when the year has none to follow. */
export function suggestPolicyNumber(taken: readonly string[], year: number): string {
  let best: { prefix: string; n: number; width: number } | null = null
  for (const number of taken) {
    const m = new RegExp(`^(.*${year}-)(\\d+)$`).exec(number)
    if (m && (best === null || Number(m[2]) > best.n)) best = { prefix: m[1]!, n: Number(m[2]), width: m[2]!.length }
  }
  return best ? `${best.prefix}${String(best.n + 1).padStart(best.width, '0')}` : ''
}
