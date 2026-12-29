/** «Брокеры» of «Расчёты по премии»: what each broker earned on the premium
 * received, what it was paid and what is still due; a row opens both lists. */

import { FileDown } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'

import { useAuth } from '../../auth/AuthContext'
import { usePageSearch } from '../../components/layout/usePageSearch'
import {
  Badge,
  Button,
  COL,
  Callout,
  Card,
  EmptyState,
  KeyFigures,
  LinkButton,
  LinkRow,
  QuickView,
  SkeletonRows,
  Table,
  Truncate,
  ViewBar,
} from '../../components/ui'
import { EM_DASH, formatAmount, formatDate, formatPercent } from '../../lib/format'
import { searchRows } from '../../lib/pageSearch'
import { useBrokerAccounts, useBrokerPayments, useCommissions } from './api'
import { PayBrokerDialog, ReverseBrokerPaymentDialog } from './dialogs'
import { mayNameParties, openInUzs, paymentsOf, pctDigits } from './model'
import type { BrokerAccount, BrokerPayment } from './model'

const COLUMNS = [COL.fill, COL.money, COL.money, COL.money]
const keyOf = (a: BrokerAccount) => `${a.broker_id}/${a.currency_code}`

export function BrokersView() {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const writer = mayNameParties(useAuth().roles)
  const [params, setParams] = useSearchParams()
  const { data, isLoading, isError } = useBrokerAccounts()
  const { query } = usePageSearch('premium')
  const [paying, setPaying] = useState<BrokerAccount | null>(null)
  const rows = useMemo(
    () => searchRows(data ?? [], query, (a: BrokerAccount) => [a.broker_name, a.registration_number, a.currency_code]),
    [data, query],
  )
  const due = useMemo(() => openInUzs(data ?? []), [data])
  const searching = query.trim() !== ''
  const shown = (data ?? []).find((a) => keyOf(a) === params.get('open'))
  const show = (key: string | null) =>
    setParams(key ? { view: 'brokers', open: key } : { view: 'brokers' }, { replace: true })
  const money = (v: number, a: BrokerAccount) => `${formatAmount(v, locale, 2)} ${a.currency_code}`

  const save = async () => {
    const { exportRowsToExcel } = await import('../../lib/exportTable')
    exportRowsToExcel(
      ['name', 'taxId', 'currency', 'policies', 'premium', 'commission', 'paid', 'balance'].map((c) =>
        t(`parties.accounts.${c}`),
      ),
      rows.map((a) => [a.broker_name, a.registration_number, a.currency_code, a.policies, a.premium, a.commission, a.paid, a.balance]),
      'TCI_brokers.xlsx',
    )
  }

  return (
    <div>
      <ViewBar
        hint={t('parties.accounts.hint')}
        actions={
          rows.length > 0 && (
            <Button variant="secondary" onClick={() => void save()}>
              <FileDown aria-hidden />
              {t('receivables.accounting.export')}
            </Button>
          )
        }
      />
      {isError ? (
        <Callout tone="neg" title={t('common.loadFailed')} />
      ) : !isLoading && !rows.length ? (
        <Card className="p-6">
          <EmptyState
            pictogram={searching ? 'search' : undefined}
            title={t(searching ? 'common.noMatches' : 'parties.accounts.empty')}
            hint={t(searching ? 'common.noMatchesHint' : 'parties.accounts.emptyHint')}
          />
        </Card>
      ) : (
        <>
          <KeyFigures
            className="mb-6"
            items={[
              {
                label: t('parties.accounts.due'),
                value: `${formatAmount(due.total, locale)} UZS`,
                meta: due.missingRates ? t('receivables.missingRates', { count: due.missingRates }) : undefined,
              },
              { label: t('parties.accounts.brokers'), value: String(new Set((data ?? []).map((a) => a.broker_id)).size) },
            ]}
          />
          <Table id="premium-brokers" columns={COLUMNS} stickyHead freezeFirst>
            <thead>
              <tr>
                <th>{t('parties.accounts.name')}</th>
                <th className="num">{t('parties.accounts.commission')}</th>
                <th className="num">{t('parties.accounts.paid')}</th>
                <th className="num">{t('parties.accounts.balance')}</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <SkeletonRows columns={COLUMNS.length} />
              ) : (
                rows.map((a) => (
                  <LinkRow
                    key={keyOf(a)}
                    to={`/premium?view=brokers&open=${encodeURIComponent(keyOf(a))}`}
                    className="transition-colors hover:bg-slate-50"
                  >
                    <td>
                      <Truncate text={a.broker_name} className="max-w-none font-medium" />
                      <span className="block text-caption text-slate-500">
                        {t('receivables.debtors.policies', { count: a.policies })}
                      </span>
                    </td>
                    <td className="num">{money(a.commission, a)}</td>
                    <td className="num">{a.paid === 0 ? EM_DASH : money(a.paid, a)}</td>
                    <td className="num font-semibold text-slate-800">
                      {money(Math.abs(a.balance), a)}
                      {a.balance < 0 && (
                        <span className="block text-caption font-normal text-warning-700">{t('parties.accounts.owesUs')}</span>
                      )}
                    </td>
                  </LinkRow>
                ))
              )}
            </tbody>
          </Table>
        </>
      )}
      <QuickView
        shown={shown ? keyOf(shown) : null}
        ids={rows.map(keyOf)}
        onShow={show}
        title={shown?.broker_name ?? ''}
        meta={shown && [shown.registration_number, shown.currency_code].filter(Boolean).join(' · ')}
        footer={
          shown && (
            <>
              <LinkButton variant="secondary" to={`/entities/${shown.broker_id}`}>
                {t('parties.accounts.openCard')}
              </LinkButton>
              {writer && shown.balance > 0 && (
                <Button onClick={() => setPaying(shown)}>{t('parties.pay.open')}</Button>
              )}
            </>
          )
        }
      >
        {shown && <Account key={keyOf(shown)} account={shown} writer={writer} />}
      </QuickView>
      {paying && <PayBrokerDialog account={paying} onClose={() => setPaying(null)} />}
    </div>
  )
}

function Account({ account: a, writer }: { account: BrokerAccount; writer: boolean }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const { data: lines } = useCommissions({ brokerId: a.broker_id })
  const { data: payments } = useBrokerPayments(a.broker_id)
  const [reversing, setReversing] = useState<BrokerPayment | null>(null)
  const money = (v: number) => `${formatAmount(v, locale, 2)} ${a.currency_code}`
  const own = (lines ?? []).filter((l) => l.currency_code === a.currency_code)
  const paid = paymentsOf(payments ?? [], a.broker_id, a.currency_code)
  const heading = 'text-lead font-semibold text-slate-800'
  return (
    <div className="flex flex-col gap-6">
      <KeyFigures
        items={[
          { label: t('parties.accounts.commission'), value: money(a.commission) },
          { label: t('parties.accounts.paid'), value: money(a.paid) },
          { label: t(a.balance < 0 ? 'parties.accounts.owesUs' : 'parties.accounts.balance'), value: money(Math.abs(a.balance)) },
        ]}
      />
      <section className="flex flex-col gap-2">
        <h3 className={heading}>{t('parties.accounts.lines')}</h3>
        {own.length === 0 ? (
          <p className="text-small text-slate-600">{t('parties.accounts.noLines')}</p>
        ) : (
          <Table columns={[COL.fill, COL.date, COL.money, COL.money]}>
            <thead>
              <tr>
                <th>{t('parties.accounts.policy')}</th>
                <th>{t('receivables.columns.date')}</th>
                <th className="num">{t('parties.accounts.premium')}</th>
                <th className="num">{t('parties.accounts.commission')}</th>
              </tr>
            </thead>
            <tbody>
              {own.map((l) => (
                <tr key={l.payment_id}>
                  <td>
                    <Link to={`/policies/${l.policy_id}?tab=parties`} className="font-medium text-accent-700 hover:underline">
                      {l.policy_number}
                    </Link>
                  </td>
                  <td>{formatDate(l.payment_date, locale)}</td>
                  <td className="num">{money(l.premium)}</td>
                  <td className="num">
                    {money(l.commission)}
                    <span className="block text-caption text-slate-500">
                      {formatPercent(l.commission_pct / 100, locale, pctDigits(l.commission_pct))}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </section>
      <section className="flex flex-col gap-2">
        <h3 className={heading}>{t('parties.accounts.payments')}</h3>
        {paid.length === 0 ? (
          <p className="text-small text-slate-600">{t('parties.accounts.noPayments')}</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {paid.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 text-small">
                <span className="min-w-0">
                  <span className="block font-medium text-slate-800">{p.reference}</span>
                  <span className="block text-caption text-slate-500">
                    {[formatDate(p.paid_on, locale), p.note].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <span className="flex flex-wrap items-center gap-3">
                  {p.reversal && <Badge tone="warn">{t('parties.reverse.mark')}</Badge>}
                  {p.reversed && <Badge tone="neutral">{t('parties.reverse.reversed')}</Badge>}
                  <span className="font-semibold tabular-nums">{money(p.reversal ? -p.amount : p.amount)}</span>
                  {writer && !p.reversal && !p.reversed && (
                    <Button size="sm" variant="ghost" onClick={() => setReversing(p)}>
                      {t('parties.reverse.open')}
                    </Button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {reversing && <ReverseBrokerPaymentDialog payment={reversing} onClose={() => setReversing(null)} />}
    </div>
  )
}
