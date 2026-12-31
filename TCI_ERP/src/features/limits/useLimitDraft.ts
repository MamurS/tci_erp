/** The drafted decision on a limit request, from the buyer's record. */

import { useAssessments } from '../entities/rating/assessmentsApi'
import { limitMethodOutdated } from '../entities/rating/limitFacts'
import { useDecisionRisk } from '../risk/integrationHooks'
import { limitDraft } from './draft'
import type { LimitRequestWithRefs } from './types'
import { useBuyerRecord } from './useBuyerRecord'
import { useSuggestedInCurrency } from './useSuggestedInCurrency'

export function useLimitDraft(request: LimitRequestWithRefs) {
  const latest = useAssessments(request.entity_id).data?.[0] ?? null
  const recommended = useSuggestedInCurrency(
    latest?.suggested_limit ?? null,
    latest?.limit_currency ?? null,
    request.currency_code,
  )
  const requested = Number(request.requested_amount)
  const record = useBuyerRecord(request.entity_id, { requested, recommended: recommended.value })
  const { ctx } = useDecisionRisk(request.entity_id)
  return {
    known: !record.loading && !record.failed,
    points: record.points,
    draft: limitDraft({
      requested,
      recommended: recommended.value,
      outdated: latest?.suggested_limit != null && limitMethodOutdated(latest.engine_version),
      blocked: Boolean(ctx?.cover_block),
      openOverdues: record.openOverdues.length,
      openClaims: record.openClaims.length,
    }),
  }
}
