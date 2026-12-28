/**
 * The tools in the company card's header (owner, 2026-12-28), open over
 * whatever tab is being read: the analyst sets the rating and the ADT, the
 * credit underwriter the limit. The database decides.
 */

import { Gauge, ShieldCheck, Zap } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'

import { useAuth } from '../../../auth/AuthContext'
import { Button } from '../../../components/ui'
import { useGradeScale } from '../../../lib/gradeScale'
import { SetAdtModal } from '../../limits/AdtSection'
import { canSetAdt } from '../../limits/adt'
import { useBuyerAdtState } from '../../limits/adtApi'
import { maySetLimit } from '../../limits/machine'
import { SetLimitStudio } from '../../limits/SetLimitStudio'
import { mayRate } from '../access'
import { useStatements } from '../api'
import { sortChronological } from '../financials/analysis'
import { useAssessments } from './assessmentsApi'
import { useRatingProposals } from './proposalsApi'
import { RATING_PROPOSAL_ANCHOR } from './RatingProposalPanel'
import { RatingStudio } from './RatingStudio'

export function CardRatingActions({ entityId }: { entityId: string }) {
  const { roles } = useAuth()
  return (
    <>
      {mayRate(roles) && <SetRating entityId={entityId} />}
      {canSetAdt(roles) && <SetAdt entityId={entityId} />}
      {maySetLimit(roles) && <SetLimit entityId={entityId} />}
    </>
  )
}

function SetRating({ entityId }: { entityId: string }) {
  const { t, i18n } = useTranslation()
  const [, setParams] = useSearchParams()
  const [open, setOpen] = useState(false)
  const proposals = useRatingProposals(entityId, true)
  const assessments = useAssessments(entityId)
  const statements = useStatements(entityId)
  const { data: bands } = useGradeScale()
  const current = assessments.data?.[0] ?? null
  const engineOpen = current !== null && current.source === 'engine' && current.confirmed_at === null

  return (
    <>
      <Button
        disabled={!proposals.data || assessments.isLoading || statements.isLoading}
        onClick={() => {
          // One proposal at a time: a waiting one is shown, not doubled.
          if (proposals.data?.can_propose) setOpen(true)
          else setParams({ tab: 'rating', focus: RATING_PROPOSAL_ANCHOR }, { replace: true })
        }}
      >
        <Gauge aria-hidden />
        {t('entities.actions.setRating')}
      </Button>
      {open && (
        <RatingStudio
          entityId={entityId}
          kind={engineOpen ? 'engine' : 'manual'}
          current={current}
          statements={sortChronological(statements.data ?? []).reverse()}
          bands={bands}
          locale={i18n.resolvedLanguage ?? 'en'}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  )
}

/** The underwriter's tool: a limit on one of the policies (0134). */
function SetLimit({ entityId }: { entityId: string }) {
  const { t } = useTranslation()
  const [, setParams] = useSearchParams()
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <ShieldCheck aria-hidden />
        {t('entities.actions.setLimit')}
      </Button>
      {open && (
        <SetLimitStudio
          entityId={entityId}
          onClose={() => setOpen(false)}
          onDone={() => {
            setOpen(false)
            setParams({ tab: 'limits' }, { replace: true })
          }}
        />
      )}
    </>
  )
}

function SetAdt({ entityId }: { entityId: string }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const state = useBuyerAdtState(entityId, true)
  const live = state.data?.live ?? null
  return (
    <>
      <Button variant="secondary" disabled={!state.data} onClick={() => setOpen(true)}>
        <Zap aria-hidden />
        {t(live ? 'limits.adt.actions.replace' : 'limits.adt.actions.set')}
      </Button>
      {open && <SetAdtModal entityId={entityId} live={live} onClose={() => setOpen(false)} />}
    </>
  )
}
