/** The figures every «requested → decided» comparison of a limit request
 * shares (the decision form, the outcome card). */

import { useAssessments } from '../entities/rating/assessmentsApi'
import { useEffectiveLimits } from './api'
import { requestScopeFilter } from './types'
import type { LimitRequestWithRefs } from './types'
import { useSuggestedInCurrency } from './useSuggestedInCurrency'

/** The figures every requested → decided bar of this request shares: the
 * engine's recommendation in the request's currency and the limit in force on
 * this scope today. */
export function useBarFigures(request: LimitRequestWithRefs) {
  const assessments = useAssessments(request.entity_id)
  const effective = useEffectiveLimits(requestScopeFilter(request))
  const latest = assessments.data?.[0] ?? null
  const suggested = useSuggestedInCurrency(
    latest?.suggested_limit ?? null,
    latest?.limit_currency ?? null,
    request.currency_code,
  )
  const current = effective.data?.[0] ?? null
  const currentAmount =
    current && current.currency_code === request.currency_code && current.approved_amount !== null
      ? Number(current.approved_amount)
      : null
  return { recommended: suggested.value, current, currentAmount }
}
