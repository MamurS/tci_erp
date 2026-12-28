/** «Задолженность байеров» (0135): what the policyholder's buyers owe, beside
 * the limits, and the form that reports it. */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button, Callout, Card, COL, EmptyState, PageHeader, Spinner, Table, Truncate } from '../../components/ui'
import { todayIso } from '../../components/ui/dateEntry'
import { usePageSearch } from '../../components/layout/usePageSearch'
import { EM_DASH, formatAmount, formatDate } from '../../lib/format'
import { searchRows } from '../../lib/pageSearch'
import { useMyBuyerDebts } from '../debt/api'
import { DebtReportModal } from '../debt/DebtReportModal'
import { DebtAmount, DebtUse } from '../debt/DebtUse'
import { reportsDue } from '../debt/model'
import { matchBuyers, useMyPolicies } from './api'
import { BuyerPicker } from './BuyerPicker'
import { PortalNoMatches, PortalSearch } from './PortalSearch'

export function PortalDebtPage() {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const { data: debts, isLoading, isError } = useMyBuyerDebts()
  const { data: policies } = useMyPolicies()
  const { query, setQuery } = usePageSearch('portal-debt')
  const [reporting, setReporting] = useState(false)
  const [sent, setSent] = useState(false)

  if (isLoading) return <Spinner label={t('common.loading')} />
  const all = debts ?? []
  const open = (policies ?? []).filter((p) => p.status === 'active' || p.status === 'suspended')
  const due = reportsDue(all, todayIso())
  const many = new Set(all.map((r) => r.policy_id)).size > 1
  const rows = searchRows(all, query, (r) => [r.buyer_name, r.policy_number, r.currency_code])

  return (
    <div className="space-y-6" data-portal-debt>
      <PageHeader
        title={t('portal.debt.title')}
        subtitle={t('portal.debt.subtitle')}
        actions={
          <Button disabled={!open.length} title={open.length ? undefined : t('portal.limits.needsActivePolicy')} onClick={() => setReporting(true)}>
            {t('portal.debt.report')}
          </Button>
        }
      />
      {sent && <Callout tone="pos" title={t('portal.debt.sent')} />}
      {isError && <Callout tone="neg" title={t('common.loadFailed')} />}
      {!sent && due.length > 0 && <Callout tone="info" title={t('portal.debt.due', { date: formatDate(due[0].date, locale) })} />}
      {all.length > 0 && <PortalSearch query={query} onChange={setQuery} placeholder={t('portal.search.debt')} />}
      <Card className="p-5">
        {!all.length ? (
          <EmptyState title={t('portal.debt.empty')} hint={t('portal.debt.emptyHint')} />
        ) : !rows.length ? (
          <PortalNoMatches onClear={() => setQuery('')} />
        ) : (
          <Table columns={[COL.fill, ...(many ? [COL.code] : []), COL.money, COL.money, COL.review, COL.date]} yields={[2]}>
            <thead>
              <tr>
                <th>{t('portal.limits.buyer')}</th>
                {many && <th>{t('portal.limits.policy')}</th>}
                <th className="num">{t('debt.columns.limit')}</th>
                <th className="num">{t('debt.columns.owed')}</th>
                <th>{t('debt.columns.used')}</th>
                <th>{t('debt.columns.asOf')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={`${r.policy_id}-${r.buyer_id}`}>
                  <td>
                    <Truncate text={r.buyer_name} className="max-w-none font-medium text-slate-800" />
                  </td>
                  {many && <td className="whitespace-nowrap text-slate-500">{r.policy_number}</td>}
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
                  <td className="text-slate-600">{r.as_of && r.outstanding !== null ? formatDate(r.as_of, locale) : EM_DASH}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      {reporting && (
        <DebtReportModal
          by="portal"
          policies={open}
          debts={all}
          policyId={due[0]?.policy_id}
          match={(list) => matchBuyers(list.map((r) => ({ name: r.name, registration_number: r.registrationNumber })))}
          picker={(add, policyId) => <BuyerPicker policyId={policyId} value={null} onChange={(b) => b && add(b)} />}
          onClose={() => setReporting(false)}
          onSaved={() => setSent(true)}
        />
      )}
    </div>
  )
}
