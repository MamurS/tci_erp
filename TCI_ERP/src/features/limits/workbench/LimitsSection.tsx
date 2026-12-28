/**
 * «Кредитные лимиты» — the credit underwriter's workbench: the portfolio
 * overview, the decision queue, the in-force register, early signals, monitoring,
 * corporate groups against their caps, and the caller's own
 * authority, as views of one section (?view=). Sales and commercial
 * underwriting see the queue and the register only (views.ts).
 */

import { lazy } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import { SectionPage } from '../../../components/ui'
import { useAuth } from '../../../auth/AuthContext'
import { useCreditPortfolio } from '../../portfolio/api'
import { CreditBookFigures } from '../../portfolio/BookFigures'
import { useOverdueNotifications } from '../../overdue/api'
import { LimitsPage } from '../LimitsPage'
import { useBuyerWatchlist } from '../signals/api'
import { awaits } from '../signals/model'
import { useGroupLimitStatus, useLimitQueue } from './api'
import { REVIEW_WINDOW_DAYS, groupsAtRisk, ratingDeteriorated, reviewsDueOrOverdue } from './model'
import { isCreditDesk, limitViewsFor, movedToRatings, parseLimitView } from './views'
import type { LimitView } from './views'

const CreditPortfolioPage = lazy(() =>
  import('../../portfolio').then((m) => ({ default: m.CreditPortfolioPage })),
)
const InForceView = lazy(() => import('./InForceView').then((m) => ({ default: m.InForceView })))
const DebtView = lazy(() => import('../../debt/DebtView').then((m) => ({ default: m.DebtView })))
const MonitoringView = lazy(() => import('./MonitoringView').then((m) => ({ default: m.MonitoringView })))
const SignalsView = lazy(() => import('../signals/SignalsView').then((m) => ({ default: m.SignalsView })))
const GroupsView = lazy(() => import('./GroupsView').then((m) => ({ default: m.GroupsView })))
const AutoDecisionsView = lazy(() =>
  import('./AutoDecisionsView').then((m) => ({ default: m.AutoDecisionsView })),
)
const AuthorityView = lazy(() => import('./AuthorityView').then((m) => ({ default: m.AuthorityView })))

export function LimitsSection() {
  const { t } = useTranslation()
  const { roles } = useAuth()
  const [params, setParams] = useSearchParams()
  const view = parseLimitView(params.get('view'), params.get('tab'), roles)
  const desk = isCreditDesk(roles)

  // The counts on the tabs. React Query shares these with the views.
  const queue = useLimitQueue(desk)
  const portfolio = useCreditPortfolio()
  const groups = useGroupLimitStatus(desk)
  const noas = useOverdueNotifications()
  const watched = useBuyerWatchlist(limitViewsFor(roles).includes('signals'))

  const rows = portfolio.data ?? []
  const monitoringCount = desk
    ? reviewsDueOrOverdue(rows, REVIEW_WINDOW_DAYS).length +
      ratingDeteriorated(rows).length +
      (noas.data ?? []).filter((n) => n.status === 'open').length +
      groupsAtRisk(groups.data ?? []).length
    : 0

  const counts: Partial<Record<LimitView, number>> = {
    queue: desk ? queue.data?.length : undefined,
    inforce: portfolio.data?.length,
    signals: watched.data?.filter(awaits).length,
    monitoring: desk && (portfolio.data || noas.data) ? monitoringCount : undefined,
  }

  const select = (next: LimitView) =>
    setParams(
      (current) => {
        const out = new URLSearchParams()
        // the queue keeps its own sub-tab; nothing else carries over
        if (next === 'queue' && current.get('tab')) out.set('tab', current.get('tab') as string)
        out.set('view', next)
        return out
      },
      { replace: true },
    )

  const tabs = limitViewsFor(roles).map((key) => ({
    key,
    label: t(`limits.views.${key}`),
    // A counting view keeps its pill's place while it is zero or loading.
    count: key in counts ? counts[key] || null : undefined,
  }))

  const body = (() => {
    switch (view) {
      case 'overview':
        return <CreditPortfolioPage />
      case 'inforce':
        return <InForceView />
      case 'debt':
        return <DebtView />
      case 'signals':
        return <SignalsView />
      case 'monitoring':
        return <MonitoringView />
      case 'groups':
        return <GroupsView />
      case 'auto':
        return <AutoDecisionsView />
      case 'authority':
        return <AuthorityView />
      default:
        return <LimitsPage />
    }
  })()

  const moved = movedToRatings(params.get('view'), roles)
  if (moved) return <Navigate to={moved} replace />

  return (
    <SectionPage
      title={t('nav.limits')}
      subtitle={t(desk ? 'limits.sectionSubtitle' : 'limits.subtitle')}
      tabs={tabs}
      active={view}
      onChange={(key) => select(key as LimitView)}
      // The desk's book on the band, on every view (the overview's figures).
      figures={limitViewsFor(roles).includes('overview') ? <CreditBookFigures rows={rows} /> : undefined}
    >
      {body}
    </SectionPage>
  )
}
