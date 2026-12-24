/**
 * «Управление данными» — the information manager's desk: their work,
 * whichever door it came through, and the companies whose data has gone stale.
 */

import { lazy } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import { SectionPage } from '../../components/ui'
import { useDataFreshness } from './api'
import { useWork } from './useWork'
import { DATA_VIEWS, parseDataView } from './views'
import type { DataView } from './views'

const QueueView = lazy(() => import('./QueueView').then((m) => ({ default: m.QueueView })))
const FreshnessView = lazy(() => import('./FreshnessView').then((m) => ({ default: m.FreshnessView })))

export function DataSection() {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const view = parseDataView(params.get('view'))

  const work = useWork()
  const freshness = useDataFreshness()

  const counts: Record<DataView, number | undefined> = {
    queue: work.mine.length,
    freshness: freshness.data?.length,
  }

  return (
    <SectionPage
      title={t('nav.data')}
      subtitle={t('data.sectionSubtitle')}
      tabs={DATA_VIEWS.map((key) => ({ key, label: t(`data.views.${key}`), count: counts[key] || undefined }))}
      active={view}
      onChange={(next) => setParams({ view: next }, { replace: true })}
    >
      {view === 'queue' && <QueueView />}
      {view === 'freshness' && <FreshnessView />}
    </SectionPage>
  )
}
