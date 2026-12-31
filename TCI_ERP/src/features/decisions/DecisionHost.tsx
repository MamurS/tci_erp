/** The decisions about a company, beside its page (components/ui/dock.ts):
 * rating, ADT and limit open here whichever tab asked for them. */

import { useCallback, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { useGradeScale } from '../../lib/gradeScale'
import { useStatements } from '../entities/api'
import { sortChronological } from '../entities/financials/analysis'
import { useAssessments } from '../entities/rating/assessmentsApi'
import { RatingStudio } from '../entities/rating/RatingStudio'
import { SetAdtModal } from '../limits/AdtSection'
import { useBuyerAdtState } from '../limits/adtApi'
import { SetLimitStudio } from '../limits/SetLimitStudio'
import { DecisionHostContext } from './host'
import type { OpenDecision } from './host'

export function DecisionHost({
  entityId,
  onLimitDone,
  children,
}: {
  entityId: string
  onLimitDone?: () => void
  children: ReactNode
}) {
  const [active, setActive] = useState<OpenDecision | null>(null)
  // What is being decided is never swept away by another button. Both are
  // stable: a page's effect that opens a form must not run again for it.
  const open = useCallback((next: OpenDecision) => setActive((now) => now ?? next), [])
  const close = useCallback(() => setActive(null), [])
  const value = useMemo(() => ({ active, open, close }), [active, open, close])
  return (
    <DecisionHostContext.Provider value={value}>
      {children}
      {active?.kind === 'rating' && <RatingDecision entityId={entityId} basis={active.basis} onClose={value.close} />}
      {active?.kind === 'adt' && <AdtDecision entityId={entityId} onClose={value.close} />}
      {active?.kind === 'limit' && (
        <SetLimitStudio
          entityId={entityId}
          policyId={active.policyId}
          onClose={value.close}
          onDone={() => {
            value.close()
            onLimitDone?.()
          }}
        />
      )}
    </DecisionHostContext.Provider>
  )
}

function RatingDecision({ entityId, basis, onClose }: { entityId: string; basis: 'manual' | 'engine'; onClose: () => void }) {
  const { i18n } = useTranslation()
  const assessments = useAssessments(entityId)
  const statements = useStatements(entityId)
  const { data: bands } = useGradeScale()
  if (assessments.isLoading || statements.isLoading) return null
  return (
    <RatingStudio
      entityId={entityId}
      kind={basis}
      current={assessments.data?.[0] ?? null}
      statements={sortChronological(statements.data ?? []).reverse()}
      bands={bands}
      locale={i18n.resolvedLanguage ?? 'en'}
      onClose={onClose}
    />
  )
}

function AdtDecision({ entityId, onClose }: { entityId: string; onClose: () => void }) {
  const state = useBuyerAdtState(entityId, true)
  if (!state.data) return null
  return <SetAdtModal entityId={entityId} live={state.data.live} onClose={onClose} />
}
