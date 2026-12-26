/** Premium earned above what is billed: the policies where the declared
 * turnover came to more than the bills, each one press from an invoice. */

import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'

import { useAuth } from '../../auth/AuthContext'
import { usePageSearch } from '../../components/layout/usePageSearch'
import {
  Badge,
  Button,
  COL,
  Card,
  EmptyState,
  LinkRow,
  RowActions,
  SkeletonRows,
  Table,
  Truncate,
  ViewBar,
  actionsCol,
} from '../../components/ui'
import { formatAmount, formatDate } from '../../lib/format'
import { searchRows } from '../../lib/pageSearch'
import { useAdditionalPremium } from './api'
import { BillAdditionalDialog } from './dialogs'
import { mayBill } from './model'
import type { AdditionalPremium } from './model'

const READ = [COL.fill, COL.review, COL.period]
const WRITE = [...READ, actionsCol(['premiumAction'])]

export function AdditionalView() {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const writer = mayBill(useAuth().roles)
  const [params, setParams] = useSearchParams()
  const { data, isLoading } = useAdditionalPremium()
  const { query } = usePageSearch('premium')
  const [chosen, setChosen] = useState<AdditionalPremium | null>(null)
  // The Agenda's link names the policy: its form opens at once.
  const linked = params.get('policy')
  const billing =
    chosen ?? (writer && linked ? (data?.find((r) => r.policy_id === linked) ?? null) : null)
  const close = () => {
    setChosen(null)
    if (linked) setParams({ view: 'additional' }, { replace: true })
  }
  const rows = useMemo(
    () =>
      searchRows(data ?? [], query, (r: AdditionalPremium) => [
        r.entity_name,
        r.policy_number,
        r.currency_code,
      ]),
    [data, query],
  )
  const columns = writer ? WRITE : READ
  const searching = query.trim() !== ''
  return (
    <div>
      <ViewBar hint={t('receivables.additional.hint')} />
      {!isLoading && !rows.length ? (
        <Card className="p-6">
          <EmptyState
            pictogram={searching ? 'search' : undefined}
            title={t(searching ? 'common.noMatches' : 'receivables.additional.empty')}
            hint={t(searching ? 'common.noMatchesHint' : 'receivables.additional.emptyHint')}
          />
        </Card>
      ) : (
        <Table id="premium-additional" columns={columns} stickyHead freezeFirst>
          <thead>
            <tr>
              <th>{t('policies.fields.policyholder')}</th>
              <th>{t('receivables.additional.period')}</th>
              <th className="num">{t('receivables.additional.unbilled')}</th>
              {writer && <th aria-label={t('common.actions')} />}
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <SkeletonRows columns={columns.length} />
            ) : (
              rows.map((r) => (
                <LinkRow
                  key={r.policy_id}
                  to={`/policies/${r.policy_id}?tab=premium`}
                  className="transition-colors hover:bg-slate-50"
                >
                  <td>
                    <Truncate text={r.entity_name} className="max-w-none font-medium" />
                    <span className="block text-caption text-slate-500">{r.policy_number}</span>
                  </td>
                  <td>
                    <Badge tone={r.final ? 'warn' : 'neutral'}>
                      {t(r.final ? 'receivables.additional.final' : 'receivables.additional.running')}
                    </Badge>
                    <span className="block text-caption text-slate-500">
                      {t('receivables.additional.until', {
                        date: formatDate(r.expiry_date, locale),
                      })}
                    </span>
                  </td>
                  <td className="num font-semibold text-slate-800">
                    {formatAmount(r.unbilled, locale)} {r.currency_code}
                    <span className="block text-caption font-normal text-slate-500">
                      {t('receivables.additional.of', {
                        billed: formatAmount(r.billed_total, locale),
                        total: formatAmount(r.due_total, locale),
                      })}
                    </span>
                  </td>
                  {writer && (
                    <RowActions>
                      <Button size="sm" onClick={() => setChosen(r)}>
                        {t('premium.actions.invoice')}
                      </Button>
                    </RowActions>
                  )}
                </LinkRow>
              ))
            )}
          </tbody>
        </Table>
      )}
      {billing && <BillAdditionalDialog row={billing} onClose={close} />}
    </div>
  )
}
