/**
 * The tools in the company card's header (owner, 2026-12-28), open beside
 * whatever tab is being read (DecisionHost): the analyst sets the rating and
 * the ADT, the credit underwriter the limit. The database decides.
 */

import { Gauge, ShieldCheck, Zap } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'

import { useAuth } from '../../../auth/AuthContext'
import { Button } from '../../../components/ui'
import { useDecisionHost } from '../../decisions/host'
import { canSetAdt } from '../../limits/adt'
import { useBuyerAdtState } from '../../limits/adtApi'
import { maySetLimit } from '../../limits/machine'
import { mayRate } from '../access'
import { useAssessments } from './assessmentsApi'
import { useRatingProposals } from './proposalsApi'
import { RATING_PROPOSAL_ANCHOR } from './RatingProposalPanel'

export function CardRatingActions({ entityId }: { entityId: string }) {
  const { t } = useTranslation()
  const { roles } = useAuth()
  const { active, open } = useDecisionHost()
  return (
    <>
      {mayRate(roles) && <SetRating entityId={entityId} />}
      {canSetAdt(roles) && <SetAdt entityId={entityId} />}
      {maySetLimit(roles) && (
        <Button disabled={active !== null} onClick={() => open({ kind: 'limit' })}>
          <ShieldCheck aria-hidden />
          {t('entities.actions.setLimit')}
        </Button>
      )}
    </>
  )
}

function SetRating({ entityId }: { entityId: string }) {
  const { t } = useTranslation()
  const [, setParams] = useSearchParams()
  const { active, open } = useDecisionHost()
  const proposals = useRatingProposals(entityId, true)
  const assessments = useAssessments(entityId)
  const current = assessments.data?.[0] ?? null
  const engineOpen = current !== null && current.source === 'engine' && current.confirmed_at === null
  return (
    <Button
      disabled={active !== null || !proposals.data || assessments.isLoading}
      onClick={() => {
        // One proposal at a time: a waiting one is shown, not doubled.
        if (proposals.data?.can_propose) open({ kind: 'rating', basis: engineOpen ? 'engine' : 'manual' })
        else setParams({ tab: 'rating', focus: RATING_PROPOSAL_ANCHOR }, { replace: true })
      }}
    >
      <Gauge aria-hidden />
      {t('entities.actions.setRating')}
    </Button>
  )
}

function SetAdt({ entityId }: { entityId: string }) {
  const { t } = useTranslation()
  const { active, open } = useDecisionHost()
  const state = useBuyerAdtState(entityId, true)
  return (
    <Button variant="secondary" disabled={active !== null || !state.data} onClick={() => open({ kind: 'adt' })}>
      <Zap aria-hidden />
      {t(state.data?.live ? 'limits.adt.actions.replace' : 'limits.adt.actions.set')}
    </Button>
  )
}
