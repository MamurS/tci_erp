/** The premium not earned yet and the losses not reported yet, by policy. */

import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { usePageSearch } from '../../components/layout/usePageSearch'
import { Card, EmptyState, ViewBar } from '../../components/ui'
import { todayIso } from '../../components/ui/dateEntry'
import { searchRows } from '../../lib/pageSearch'
import { useReservePosition } from './api'
import { policyRows } from './model'
import type { PolicyRow } from './model'
import { PoliciesTable } from './PoliciesTable'

export function PoliciesView() {
  const { t } = useTranslation()
  const { data, isLoading } = useReservePosition(todayIso())
  const { query } = usePageSearch('reserves')
  const rows = useMemo(
    () => searchRows(policyRows(data ?? []), query, (r: PolicyRow) => [r.policy_number, r.policyholder, r.currency_code]),
    [data, query],
  )
  const searching = query.trim() !== ''
  return (
    <div>
      <ViewBar hint={t('reserves.policies.hint')} />
      {!isLoading && !rows.length ? (
        <Card className="p-6">
          <EmptyState
            pictogram={searching ? 'search' : undefined}
            title={t(searching ? 'common.noMatches' : 'reserves.policies.empty')}
            hint={searching ? t('common.noMatchesHint') : undefined}
          />
        </Card>
      ) : (
        <PoliciesTable id="reserve-policies" rows={isLoading ? null : rows} />
      )}
    </div>
  )
}
