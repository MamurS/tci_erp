/** «Задолженность» of «Кредитные лимиты» (0135): what the buyers owe today
 * beside their limits — which are overrun, which are full, which nobody uses,
 * and who has not reported. */

import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Scale } from 'lucide-react'

import { useAuth } from '../../auth/AuthContext'
import {
  Button,
  Card,
  Chips,
  COL,
  EmptyState,
  KeyFigures,
  LinkRow,
  SkeletonRows,
  Table,
  Truncate,
  ViewBar,
} from '../../components/ui'
import { todayIso } from '../../components/ui/dateEntry'
import { usePageSearch } from '../../components/layout/usePageSearch'
import { EM_DASH, formatAmount, formatCompact, formatDate } from '../../lib/format'
import { searchRows } from '../../lib/pageSearch'
import { hasRole } from '../../lib/roles'
import { useBuyerDebts } from './api'
import { DebtAmount, DebtUse } from './DebtUse'
import { countDebts, DEBT_FILTERS, debtTotals, isSilent, matchesDebtFilter } from './model'
import type { DebtFilter } from './model'
import { StaffDebtReport } from './StaffDebtReport'

const COLUMNS = [COL.fill, COL.moneyShort, COL.moneyShort, COL.review, COL.date]

export function DebtView() {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const { roles } = useAuth()
  const { data, isLoading, isError } = useBuyerDebts()
  const { query } = usePageSearch('limits')
  const [filter, setFilter] = useState<DebtFilter>('all')
  const [entering, setEntering] = useState(false)
  const today = todayIso()

  const all = useMemo(() => data ?? [], [data])
  const counts = countDebts(all, today)
  const totals = debtTotals(all)
  const rows = searchRows(
    all.filter((r) => matchesDebtFilter(r, filter, today)),
    query,
    (r) => [r.buyer_name, r.policyholder_name, r.policy_number, r.buyer_country, r.currency_code],
  )
  const narrowed = query.trim() !== '' || filter !== 'all'
  const uzs = (v: number) => `${formatCompact(v, locale, 1)} UZS`
  const may = hasRole(roles, 'credit_underwriter', 'commercial_underwriter', 'sales')

  return (
    <div data-debt-view>
      <ViewBar
        hint={t('debt.hint')}
        actions={
          may && (
            <Button onClick={() => setEntering(true)}>
              <Scale />
              {t('debt.enter')}
            </Button>
          )
        }
      />
      {all.length > 0 && (
        <>
          <KeyFigures
            items={[
              { label: t('debt.totals.debt'), value: uzs(totals.debtUzs), meta: totals.missingRates ? t('limits.missingRates', { count: totals.missingRates }) : undefined },
              { label: t('debt.totals.used'), value: totals.usedPct === null ? EM_DASH : `${totals.usedPct}%`, meta: t('debt.totals.usedNote') },
              { label: t('debt.totals.over'), value: uzs(totals.overUzs), tone: totals.overUzs > 0 ? 'neg' : 'default' },
              { label: t('debt.totals.overdue'), value: uzs(totals.overdueUzs), tone: totals.overdueUzs > 0 ? 'neg' : 'default' },
            ]}
          />
          <div className="mb-4">
            <Chips
              label={t('debt.filter')}
              value={filter}
              onChange={setFilter}
              options={DEBT_FILTERS.filter((f) => f === 'all' || counts[f] > 0 || f === filter).map((f) => ({
                key: f,
                label: `${t(`debt.filters.${f}`)} · ${counts[f]}`,
              }))}
            />
          </div>
        </>
      )}
      {!isLoading && !rows.length ? (
        <Card className="p-6">
          <EmptyState
            pictogram={narrowed ? 'search' : undefined}
            title={t(isError ? 'common.loadFailed' : narrowed ? 'common.noMatches' : 'debt.empty')}
            hint={isError ? undefined : t(narrowed ? 'common.noMatchesHint' : 'debt.emptyHint')}
          />
        </Card>
      ) : (
        <Table id="limit-debt" columns={COLUMNS} yields={[4]} stickyHead freezeFirst>
          <thead>
            <tr>
              <th>{t('limits.fields.buyer')}</th>
              <th className="num">{t('debt.columns.limit')}</th>
              <th className="num">{t('debt.columns.owed')}</th>
              <th>{t('debt.columns.used')}</th>
              <th>{t('debt.columns.asOf')}</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <SkeletonRows columns={COLUMNS.length} />
            ) : (
              rows.map((r) => (
                <LinkRow key={`${r.policy_id}-${r.buyer_id}`} to={`/entities/${r.buyer_id}?tab=limits`}>
                  <td>
                    <Truncate text={r.buyer_name} className="max-w-none font-medium text-slate-800" />
                    <Truncate text={`${r.policyholder_name} · ${r.policy_number}`} className="max-w-none text-caption text-slate-500" />
                  </td>
                  <td className="num">
                    {r.limit_amount !== null ? (
                      `${formatAmount(r.limit_amount, locale, 0)} ${r.currency_code}`
                    ) : r.outcome === null && r.cover ? (
                      <>
                        {formatAmount(r.cover, locale, 0)} {r.currency_code}
                        <span className="block text-caption text-slate-500">{t('debt.underDl')}</span>
                      </>
                    ) : (
                      EM_DASH
                    )}
                  </td>
                  <td className="num">
                    <DebtAmount debt={r} />
                  </td>
                  <td>
                    <DebtUse debt={r} />
                  </td>
                  <td className={r.as_of && isSilent(r, today) ? 'text-warn-500' : 'text-slate-600'}>
                    {r.as_of && r.outstanding !== null ? formatDate(r.as_of, locale) : EM_DASH}
                  </td>
                </LinkRow>
              ))
            )}
          </tbody>
        </Table>
      )}
      {entering && <StaffDebtReport debts={all} onClose={() => setEntering(false)} />}
    </div>
  )
}
