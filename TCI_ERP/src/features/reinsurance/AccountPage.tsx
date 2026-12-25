/** One technical account: its balance, each reinsurer's part and payments, the
 * lines behind it and the bordereaux sent with it. */

import { Printer } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router-dom'

import { useAuth } from '../../auth/AuthContext'
import {
  Badge,
  Button,
  COL,
  Callout,
  Card,
  DetailHeader,
  EmptyState,
  KeyFigures,
  Spinner,
  Table,
  Truncate,
  labelCol,
} from '../../components/ui'
import { EM_DASH, formatAmount, formatDate, formatPercent, formatPeriod } from '../../lib/format'
import { directionOf } from './accounts'
import type { AccountShare, ReinsurerPayment } from './accounts'
import { useAccountLines, useAccounts, useReinsurerPayments } from './api'
import { Bordereaux } from './Bordereaux'
import { LinesTable } from './LinesTable'
import { mayWriteReinsurance } from './model'
import { AccountStateBadge, BalanceText } from './parts'
import { PaymentModal } from './PaymentModal'
import { ReasonModal } from './ReasonModal'

export function AccountPage() {
  const { accountId = '' } = useParams()
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const writer = mayWriteReinsurance(useAuth().actingRole)
  const { data, isLoading } = useAccounts()
  const { data: lines } = useAccountLines(accountId)
  const { data: payments } = useReinsurerPayments(accountId)
  const [paying, setPaying] = useState<AccountShare | null>(null)
  const [reversing, setReversing] = useState<ReinsurerPayment | null>(null)
  const [cancelling, setCancelling] = useState(false)
  if (isLoading) return <Spinner label={t('common.loading')} />
  const account = data?.find((a) => a.id === accountId)
  if (!account)
    return (
      <Card className="p-6">
        <EmptyState
          pictogram="search"
          title={t('reinsurance.accounts.notFound')}
          action={
            <Link
              to="/reinsurance?view=accounts"
              className="font-medium text-accent-600 hover:underline"
            >
              {t('reinsurance.accounts.back')}
            </Link>
          }
        />
      </Card>
    )
  const live = account.state !== 'cancelled'
  const money = (v: number) => `${formatAmount(v, locale, 2)} ${account.currency_code}`
  const heading = 'mb-3 text-title font-semibold text-slate-800'

  return (
    <div>
      <DetailHeader
        eyebrow={`${t('reinsurance.columns.account')} · ${account.treaty_name}`}
        title={account.account_number}
        status={<AccountStateBadge state={account.state} />}
        meta={[
          formatPeriod(account.period_from, account.period_to, locale),
          account.currency_code,
          <Link
            key="treaty"
            to={`/reinsurance/${account.treaty_id}`}
            className="font-medium text-accent-700 hover:underline"
          >
            {account.treaty_number}
          </Link>,
        ]}
        actions={
          <>
            <Link
              to={`/reinsurance/accounts/${account.id}/print`}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-small font-medium text-slate-700 hover:bg-slate-50"
            >
              <Printer className="size-4" aria-hidden />
              {t('reinsurance.actions.printAccount')}
            </Link>
            {writer && account.may_cancel && (
              <Button variant="danger" onClick={() => setCancelling(true)}>
                {t('reinsurance.actions.cancelAccount')}
              </Button>
            )}
          </>
        }
      />
      {account.cancel_reason && (
        <Callout
          tone="neg"
          className="mb-4"
          title={t('reinsurance.accounts.cancelledOn', {
            date: formatDate(account.cancelled_at, locale),
          })}
        >
          {account.cancel_reason}
        </Callout>
      )}
      {account.note && (
        <Callout tone="info" className="mb-4" title={t('reinsurance.fields.notes')}>
          {account.note}
        </Callout>
      )}
      <KeyFigures
        items={[
          {
            label: t('reinsurance.columns.balance'),
            value: money(Math.abs(account.balance)),
            meta: t(`reinsurance.direction.${directionOf(account.balance)}`),
          },
          {
            label: t('reinsurance.columns.outstanding'),
            value: live ? money(Math.abs(account.outstanding)) : EM_DASH,
            tone: account.state === 'overdue' ? 'neg' : undefined,
          },
          { label: t('reinsurance.columns.dueOn'), value: formatDate(account.due_on, locale) },
        ]}
      />

      <section className="mb-6">
        <h2 className={heading}>{t('reinsurance.form.panel')}</h2>
        <Table
          columns={[
            COL.fill,
            COL.money,
            COL.money,
            COL.money,
            ...(writer && live ? [labelCol('payReinsurer')] : []),
          ]}
        >
          <thead>
            <tr>
              <th>{t('reinsurance.fields.reinsurer')}</th>
              <th className="num">{t('reinsurance.columns.part')}</th>
              <th className="num">{t('reinsurance.columns.paid')}</th>
              <th className="num">{t('reinsurance.columns.outstanding')}</th>
              {writer && live && <th aria-label={t('reinsurance.actions.pay')} />}
            </tr>
          </thead>
          <tbody>
            {account.shares.map((s) => (
              <tr key={s.entity_id}>
                <td>
                  <span className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/entities/${s.entity_id}`}
                      className="font-medium text-accent-700 hover:underline"
                    >
                      {s.name}
                    </Link>
                    {s.is_lead && <Badge tone="accent">{t('reinsurance.fields.lead')}</Badge>}
                  </span>
                  <span className="block text-caption text-slate-500">
                    {formatPercent(s.share_pct / 100, locale)}
                  </span>
                </td>
                <td className="num">
                  <BalanceText value={s.balance} currency={account.currency_code} />
                </td>
                <td className="num">{s.paid === 0 ? EM_DASH : money(Math.abs(s.paid))}</td>
                <td className="num">
                  {live && s.outstanding !== 0 ? money(Math.abs(s.outstanding)) : EM_DASH}
                </td>
                {writer && live && (
                  <td data-actions>
                    {s.outstanding !== 0 && (
                      <Button size="sm" onClick={() => setPaying(s)}>
                        {t('reinsurance.actions.pay')}
                      </Button>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </Table>
      </section>

      {!!payments?.length && (
        <section className="mb-6">
          <h2 className={heading}>{t('reinsurance.payment.list')}</h2>
          <Table
            columns={[
              COL.date,
              COL.fill,
              COL.fill,
              COL.money,
              ...(writer ? [labelCol('payReinsurer')] : []),
            ]}
          >
            <thead>
              <tr>
                <th>{t('reinsurance.payment.paidOn')}</th>
                <th>{t('reinsurance.fields.reinsurer')}</th>
                <th>{t('reinsurance.payment.reference')}</th>
                <th className="num">{t('reinsurance.payment.amount')}</th>
                {writer && <th aria-label={t('reinsurance.actions.reversePayment')} />}
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id} className={p.reversed || p.reverses_id ? 'text-slate-500' : ''}>
                  <td>{formatDate(p.paid_on, locale)}</td>
                  <td>
                    <Truncate text={p.entity_name} className="max-w-none" />
                  </td>
                  <td>
                    <Truncate text={p.reference} className="max-w-none" />
                    {(p.reversed || p.reverses_id) && (
                      <span className="block text-caption">
                        {t(
                          p.reversed
                            ? 'reinsurance.payment.reversed'
                            : 'reinsurance.payment.reversal',
                        )}
                      </span>
                    )}
                  </td>
                  <td className="num">{money(p.reverses_id ? -p.amount : p.amount)}</td>
                  {writer && (
                    <td data-actions>
                      {!p.reversed && !p.reverses_id && (
                        <Button size="sm" variant="secondary" onClick={() => setReversing(p)}>
                          {t('reinsurance.actions.reversePayment')}
                        </Button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </Table>
        </section>
      )}

      <section className="mb-6">
        <h2 className={heading}>{t('reinsurance.issue.lines')}</h2>
        {!lines ? (
          <Spinner label={t('common.loading')} />
        ) : lines.length === 0 ? (
          <Card className="px-5 py-4 text-small text-slate-600">
            {t('reinsurance.issue.noLines')}
          </Card>
        ) : (
          <LinesTable lines={lines} currency={account.currency_code} />
        )}
      </section>
      <Bordereaux account={account} />

      {paying && <PaymentModal account={account} share={paying} onClose={() => setPaying(null)} />}
      {reversing && (
        <ReasonModal
          kind="reversePayment"
          id={reversing.id}
          name={`${reversing.entity_name} · ${money(reversing.amount)}`}
          onClose={() => setReversing(null)}
        />
      )}
      {cancelling && (
        <ReasonModal
          kind="cancelAccount"
          id={account.id}
          name={account.account_number}
          onClose={() => setCancelling(false)}
        />
      )}
    </div>
  )
}
