/** Row types mirroring the `tci` schema (migrations 0013, 0017). */

import type { AuthorityScope, GradeBand } from '../../lib/roles'

export const LIMIT_REQUEST_STATUSES = [
  'draft', 'submitted', 'information_gathering', 'under_review', 'escalated', 'decided', 'withdrawn',
] as const
export type LimitRequestStatus = (typeof LIMIT_REQUEST_STATUSES)[number]

export const DECISION_OUTCOMES = ['approved', 'partial', 'declined', 'revoked'] as const
export type DecisionOutcome = (typeof DECISION_OUTCOMES)[number]

export const DECISION_LIFECYCLES = ['effective', 'superseded', 'expired', 'revoked_lc'] as const
export type DecisionLifecycle = (typeof DECISION_LIFECYCLES)[number]

/** Two-stage decisions (migration 0020): credit underwriting owns the risk
 * view; commercial underwriting may re-shape ONLY amount and payment terms. */
export const DECISION_STAGES = ['credit', 'commercial'] as const
export type DecisionStage = (typeof DECISION_STAGES)[number]

export const RELEASE_KINDS = ['sales_confirmed', 'silent_consent', 'immediate'] as const
export type ReleaseKindValue = (typeof RELEASE_KINDS)[number]

export const CONDITION_TYPES = [
  'security', 'appraisal', 'reporting', 'payment_terms', 'other',
] as const
export type ConditionType = (typeof CONDITION_TYPES)[number]

export interface CreditLimitRequest {
  id: string
  policy_id: string
  entity_id: string
  requested_amount: number
  currency_code: string
  requested_payment_terms_days: number | null
  justification: string | null
  status: LimitRequestStatus
  /** Set when the request was raised inside an insurance submission
   * (migration 0019); null for standalone in-force requests. */
  insurance_request_id: string | null
  requested_by: string
  /** 0134: set by the credit underwriter, not asked for by anyone. */
  own_initiative?: boolean
  submitted_at: string | null
  /** 0105: decide by this day; null while nobody can decide yet. */
  decision_due_on?: string | null
  decided_at: string | null
  withdrawn_at: string | null
  withdraw_comment: string | null
  /** 0075: who withdrew it, from the portal or a staff screen. */
  withdrawn_by?: string | null
  withdrawn_via?: 'staff' | 'portal' | null
  /** 0075: the request the policyholder withdrew to send this one instead. */
  replaces_request_id?: string | null
  created_at: string
  updated_at: string
}

/** A policyholder's change to a request (tci.limit_request_amendments, 0075):
 * in place before review, or carried by a replacing request after. */
export interface LimitRequestAmendment {
  id: string
  request_id: string | null
  proposal_id: string | null
  kind: 'amended' | 'replaced'
  replaced_request_id: string | null
  amended_at: string
  status_at: string
  currency_code: string
  from_amount: number
  to_amount: number
  from_payment_terms_days: number | null
  to_payment_terms_days: number | null
  from_justification: string | null
  to_justification: string | null
}

export interface LimitRequestWithRefs extends CreditLimitRequest {
  legal_entities: { name: string } | null
  policies: {
    policy_number: string
    currency_code: string
    entity_id: string
    legal_entities: { name: string } | null
  } | null
  /** The submission a pre-bind request belongs to (policy_id is null until
   * bind adopts it): its number and its applicant stand in for the policy
   * and the policyholder. */
  insurance_requests: {
    request_number: string
    legal_entities: { name: string } | null
  } | null
}

export interface DecisionCondition {
  id: string
  decision_id: string
  condition_type: ConditionType
  description: string
}

export interface CreditLimitDecision {
  id: string
  request_id: string
  outcome: DecisionOutcome
  approved_amount: number | null
  currency_code: string
  valid_from: string
  valid_until: string | null
  based_on_assessment_id: string | null
  comment: string | null
  /** Null for a decision a system made (an NOA or claim suspension, 0028;
   * an auto decision, 0061): its mark is `system_reason_key`. */
  decided_by: string | null
  decided_at: string
  lifecycle: DecisionLifecycle
  system_generated?: boolean
  /** An i18n key (limits.systemReason.*, limits.auto.adt), never text. */
  system_reason_key?: string | null
  /** The ADT an auto decision was charged to (0061). */
  adt_id?: string | null
  // Stage + release (migration 0020)
  stage: DecisionStage
  adjusts_decision_id: string | null
  payment_terms_days: number | null
  released_at: string | null
  release_kind: ReleaseKindValue | null
  held: boolean
  hold_comment: string | null
}

export interface DecisionWithConditions extends CreditLimitDecision {
  decision_conditions: DecisionCondition[]
}

/** tci.v_effective_limits row. */
export interface EffectiveLimit {
  decision_id: string
  policy_id: string
  entity_id: string
  request_id: string
  requested_amount: number
  outcome: DecisionOutcome
  approved_amount: number | null
  currency_code: string
  valid_from: string
  valid_until: string | null
  based_on_assessment_id: string | null
  comment: string | null
  decided_by: string
  decided_at: string
  conditions_count: number
  insurance_request_id: string | null
  // Stage precedence + release state (migration 0020)
  stage: DecisionStage
  payment_terms_days: number | null
  credit_decision_id: string
  credit_amount: number | null
  commercially_adjusted: boolean
  released_at: string | null
  release_kind: ReleaseKindValue | null
  held: boolean
  hold_comment: string | null
  client_visible: boolean
}

/** tci.v_buyer_exposure row. */
export interface BuyerExposure {
  entity_id: string
  policies_count: number
  exposure_uzs: number | null
  missing_rates: number
}

/** tci.authority_grants row - the 2D authority matrix (migration 0017). */
export interface AuthorityGrant {
  id: string
  user_id: string
  applies_to: AuthorityScope
  grade_band: GradeBand
  max_amount: number
  currency_code: string
  valid_from: string
  valid_to: string | null
  created_by: string
  created_at: string
  updated_at: string
}

export interface ConditionInput {
  condition_type: ConditionType
  description: string
}

/** The filter that finds the effective limit THIS request would supersede:
 * its own scope, tci.limit_scope(policy_id, insurance_request_id). A pre-bind
 * request has no policy, and filtering by the buyer alone picked up the
 * buyer's limit on some other policy — shown as «will be superseded» and
 * offered for commercial adjustment although it is a different scope. */
export function requestScopeFilter(
  request: Pick<CreditLimitRequest, 'entity_id' | 'policy_id' | 'insurance_request_id'>,
): { entityId: string; policyId?: string; insuranceRequestId?: string } {
  if (request.policy_id) return { entityId: request.entity_id, policyId: request.policy_id }
  return { entityId: request.entity_id, insuranceRequestId: request.insurance_request_id ?? '' }
}
