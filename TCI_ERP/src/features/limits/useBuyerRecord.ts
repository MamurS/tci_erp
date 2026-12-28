/**
 * What the system already knows of a debtor, read once for the decision page
 * (BuyerDossier) and the risk report: exposure on every policy, overdue
 * accounts, claims, past decisions, three years of figures, and the arguments
 * the rules of dossier.ts draw from them.
 */

import { todayIso } from '../../components/ui/dateEntry'
import { useBuyerDebts } from '../debt/api'
import { buyerDebtSummary } from '../debt/model'
import { useClaims } from '../claims'
import { isOpen as claimIsOpen } from '../claims/machine'
import { useEntity, useStatements } from '../entities/api'
import { useAssessments } from '../entities/rating/assessmentsApi'
import { isFreeZone, limitMethodOutdated, ownersKnown } from '../entities/rating/limitFacts'
import { useOverdueNotifications } from '../overdue/api'
import { useBuyerRiskContext } from '../risk/api'
import { useBeneficialOwners } from '../sanctions/api'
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
  const entity = useEntity(buyer)
  const owners = useBeneficialOwners(buyer)
  const risk = useBuyerRiskContext(buyer)
  const debts = useBuyerDebts(buyer)
  const queries = [debts, entity, owners, risk, statements, assessments, decisions, exposure, allOverdues, claimRows]

  const overdues = (allOverdues.data ?? []).filter((o) => o.buyer_entity_id === buyer)
  const openOverdues = overdues.filter((o) => o.status === 'open')
  const claims = claimRows.data ?? []
  const openClaims = claims.filter((c) => claimIsOpen(c.status))
  const past = decisions.data ?? []
  const years = dossierYears(statements.data ?? [])
  const latest = [...(statements.data ?? [])].sort((a, b) => b.period_end_date.localeCompare(a.period_end_date))[0]
  const rated = assessments.data?.[0]
  const debt = buyerDebtSummary(debts.data ?? [], todayIso())
  const points = dossierPoints({
    debt,
    years,
    audited: latest ? latest.audited : null,
    freeZone: entity.data ? isFreeZone(entity.data) : false,
    ownersKnown: ownersKnown(owners.data),
    sectorGrade: risk.data?.sector_grade ?? null,
    sectorOutlook: risk.data?.sector_outlook ?? null,
    limitOutdated: rated?.suggested_limit != null && limitMethodOutdated(rated.engine_version),
    latestPeriodEnd: latest?.period_end_date ?? null,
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
    debt,
    debts: debts.data ?? [],
  }
}

export type BuyerRecord = ReturnType<typeof useBuyerRecord>
