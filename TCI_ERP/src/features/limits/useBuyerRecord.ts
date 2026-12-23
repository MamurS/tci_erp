/**
 * What the system already knows of a debtor, read once for the decision page
 * (BuyerDossier) and the risk report: exposure on every policy, overdue
 * accounts, claims, past decisions, three years of figures, and the arguments
 * the rules of dossier.ts draw from them.
 */

import { todayIso } from '../../components/ui/dateEntry'
import { useClaims } from '../claims'
import { isOpen as claimIsOpen } from '../claims/machine'
import { useStatements } from '../entities/api'
import { useAssessments } from '../entities/rating/assessmentsApi'
import { useOverdueNotifications } from '../overdue/api'
import { useBuyerDecisions, useBuyerExposure } from './api'
import { dossierPoints, dossierYears } from './dossier'

export function useBuyerRecord(
  buyer: string,
  /** The amount asked for against the recommended limit, in one currency. */
  asked: { requested: number | null; recommended: number | null } = { requested: null, recommended: null },
) {
  const statements = useStatements(buyer)
  const assessments = useAssessments(buyer)
  const decisions = useBuyerDecisions(buyer)
  const exposure = useBuyerExposure(buyer)
  const allOverdues = useOverdueNotifications()
  const claimRows = useClaims({ entityId: buyer })
  const queries = [statements, assessments, decisions, exposure, allOverdues, claimRows]

  const overdues = (allOverdues.data ?? []).filter((o) => o.buyer_entity_id === buyer)
  const openOverdues = overdues.filter((o) => o.status === 'open')
  const claims = claimRows.data ?? []
  const openClaims = claims.filter((c) => claimIsOpen(c.status))
  const past = decisions.data ?? []
  const years = dossierYears(statements.data ?? [])
  const points = dossierPoints({
    years,
    latestPeriodEnd: (statements.data ?? []).reduce<string | null>(
      (max, s) => (max === null || s.period_end_date > max ? s.period_end_date : max),
      null,
    ),
    grades: (assessments.data ?? []).map((a) => a.rating_grade),
    openOverdues,
    resolvedOverdues: overdues.length - openOverdues.length,
    openClaims: openClaims.length,
    closedClaims: claims.filter((c) => !claimIsOpen(c.status) && Number(c.approved_indemnity ?? 0) > 0).length,
    revocations: past.filter((d) => d.outcome === 'revoked').length,
    requested: asked.requested,
    recommended: asked.recommended,
    today: todayIso(),
  })

  return {
    // «No overdue accounts on record» is only said once the record was read.
    failed: queries.some((q) => q.isError),
    loading: queries.some((q) => q.isLoading),
    exposure: exposure.data ?? null,
    overdues,
    openOverdues,
    claims,
    openClaims,
    decisions: past,
    years,
    points,
  }
}

export type BuyerRecord = ReturnType<typeof useBuyerRecord>
