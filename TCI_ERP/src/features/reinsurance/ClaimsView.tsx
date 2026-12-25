/** The reinsurers' part of each claim, in the claim's own currency. */

import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { usePageSearch } from '../../components/layout/usePageSearch'
import {
  COL,
  EmptyState,
  LinkRow,
  SkeletonRows,
  Table,
  Truncate,
  ViewBar,
} from '../../components/ui'
import { formatAmount, formatDate } from '../../lib/format'
import { searchRows } from '../../lib/pageSearch'
import { useClaimShares } from './api'
import type { ClaimShare } from './model'

const COLUMNS = [COL.code, COL.fill, COL.date, COL.money, COL.amount, COL.amount, COL.amount]

export function ClaimsView() {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const { data, isLoading } = useClaimShares()
  const { query } = usePageSearch('reinsurance')
  const rows = useMemo(
    () =>
      searchRows(data ?? [], query, (r: ClaimShare) => [
        r.claim_number,
        r.policy_number,
        r.entity_name,
        r.currency_code,
      ]),
    [data, query],
  )
  const searching = query.trim() !== ''
  return (
    <div>
      <ViewBar hint={t('reinsurance.claims.hint')} />
      {!isLoading && !rows.length ? (
        <EmptyState
          pictogram={searching ? 'search' : undefined}
          title={t(searching ? 'common.noMatches' : 'reinsurance.claims.empty')}
          hint={t(searching ? 'common.noMatchesHint' : 'reinsurance.claims.emptyHint')}
        />
      ) : (
        <Table id="reinsurance-claims" columns={COLUMNS} yields={[2]} stickyHead freezeFirst>
          <thead>
            <tr>
              <th>{t('reinsurance.columns.claim')}</th>
              <th>{t('reinsurance.columns.buyer')}</th>
              <th>{t('reinsurance.columns.lossDate')}</th>
              <th className="num">{t('reinsurance.columns.incurred')}</th>
              <th className="num">{t('reinsurance.split.quotaShare')}</th>
              <th className="num">{t('reinsurance.split.excess')}</th>
              <th className="num">{t('reinsurance.split.net')}</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <SkeletonRows columns={COLUMNS.length} />
            ) : (
              rows.map((r) => (
                <LinkRow
                  key={r.claim_id}
                  to={`/claims/${r.claim_id}`}
                  className="transition-colors hover:bg-slate-50"
                >
                  <td className="font-medium text-slate-800 tabular-nums">{r.claim_number}</td>
                  <td>
                    <Truncate text={r.entity_name} className="max-w-none text-slate-800" />
                    <span className="block truncate text-caption text-slate-500">
                      {r.policy_number}
                    </span>
                  </td>
                  <td className="text-slate-600">{formatDate(r.loss_date, locale)}</td>
                  <td className="num">
                    {formatAmount(r.incurred, locale, 2)} {r.currency_code}
                  </td>
                  <td className="num">{formatAmount(r.qs_incurred, locale, 2)}</td>
                  <td className="num">{formatAmount(r.xl_incurred, locale, 2)}</td>
                  <td className="num font-semibold text-slate-800">
                    {formatAmount(r.net_incurred, locale, 2)}
                  </td>
                </LinkRow>
              ))
            )}
          </tbody>
        </Table>
      )}
    </div>
  )
}
