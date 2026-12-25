/** Every claim and overdue account a reserve is held for, today. */

import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { usePageSearch } from '../../components/layout/usePageSearch'
import { Card, EmptyState, ViewBar } from '../../components/ui'
import { todayIso } from '../../components/ui/dateEntry'
import { searchRows } from '../../lib/pageSearch'
import { useReservePosition } from './api'
import { LossesTable } from './LossesTable'
import { lossRows } from './model'
import type { LossRow } from './model'

export function LossesView() {
  const { t } = useTranslation()
  const { data, isLoading } = useReservePosition(todayIso())
  const { query } = usePageSearch('reserves')
  const rows = useMemo(
    () =>
      searchRows(lossRows(data ?? []), query, (r: LossRow) => [
        r.line.claim_number,
        r.line.policy_number,
        r.line.buyer,
        r.line.currency_code,
        t(`reserves.lineBasis.${r.line.basis}`),
      ]),
    [data, query, t],
  )
  const searching = query.trim() !== ''
  return (
    <div>
      <ViewBar hint={t('reserves.claims.hint')} />
      {!isLoading && !rows.length ? (
        <Card className="p-6">
          <EmptyState
            pictogram={searching ? 'search' : undefined}
            title={t(searching ? 'common.noMatches' : 'reserves.claims.empty')}
            hint={t(searching ? 'common.noMatchesHint' : 'reserves.claims.emptyHint')}
          />
        </Card>
      ) : (
        <LossesTable id="reserve-claims" rows={isLoading ? null : rows} />
      )}
    </div>
  )
}
