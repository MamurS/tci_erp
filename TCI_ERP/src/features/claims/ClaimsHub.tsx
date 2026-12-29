/** «Претензии»: the queue of claims and the debts we collect. */

import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'

import { SectionPage } from '../../components/ui'
import { CollectionsView } from '../collection/CollectionsView'
import { ClaimsPage } from './ClaimsPage'

export function ClaimsHub() {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const view = params.get('view') === 'collection' ? 'collection' : 'queue'
  return (
    <SectionPage
      title={t('claims.title')}
      subtitle={t('claims.subtitle')}
      tabs={(['queue', 'collection'] as const).map((key) => ({ key, label: t(`collection.views.${key}`) }))}
      active={view}
      onChange={(key) => setParams(key === 'queue' ? {} : { view: key }, { replace: true })}
    >
      {view === 'collection' ? <CollectionsView /> : <ClaimsPage />}
    </SectionPage>
  )
}
