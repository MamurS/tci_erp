/** The statement sent to the reinsurers, on A4: the balance item by item, each
 * reinsurer's part, and the lines behind it. The browser saves it as PDF. */

import { ArrowLeft, Printer } from 'lucide-react'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams, useSearchParams } from 'react-router-dom'

import { EmptyState, Segmented, Spinner } from '../../components/ui'
import { useFixedT } from '../../i18n/useFixedT'
import { EM_DASH, formatAmount, formatDate, formatPercent } from '../../lib/format'
import { usePrintScale } from '../account/uiScaleApi'
import { useInsurerProfile } from '../wording/api'
import { directionOf, groupLines, signOf, totalsOf } from './accounts'
import { useAccountLines, useAccounts } from './api'

const LANGUAGES = ['en', 'ru', 'uz'] as const

export function AccountPrintPage() {
  usePrintScale()
  const { t } = useTranslation()
  const { accountId = '' } = useParams()
  const [params, setParams] = useSearchParams()
  // Reinsurers are abroad: English unless another language is asked for.
  const lang = LANGUAGES.find((l) => l === params.get('lang')) ?? 'en'
  const doc = useFixedT(lang)
  const { data, isLoading } = useAccounts()
  const { data: lines } = useAccountLines(accountId)
  const { data: insurer } = useInsurerProfile()
  const account = data?.find((a) => a.id === accountId)
  const title = account ? `${doc.t('reinsurance.columns.account')} ${account.account_number}` : ''
  useEffect(() => {
    if (title) document.title = title
  }, [title])
  const money = (v: number) => formatAmount(v, lang, 2)
  const totals = totalsOf(lines ?? [])
  const cell = 'border-b border-slate-200 py-2 pr-4 align-top last:pr-0'
  const right = `${cell} num text-end tabular-nums whitespace-nowrap`

  return (
    <div className="min-h-screen bg-slate-100 print:bg-white">
      <style>
        {
          '@page { size: A4; margin: 18mm; } @media print { html, body { background: #fff !important; } tr { break-inside: avoid; } }'
        }
      </style>
      <div
        className="sticky top-0 z-raised flex flex-wrap items-center gap-3 bg-accent-600 px-4 py-2 text-white print:hidden"
        data-brand-surface
      >
        <Link
          to={`/reinsurance/accounts/${accountId}`}
          className="inline-flex items-center gap-2 rounded-md px-2 py-1 text-small text-white/85 hover:bg-white/10 hover:text-white"
        >
          <ArrowLeft className="size-4" aria-hidden />
          {t('reinsurance.accounts.backToAccount')}
        </Link>
        <span className="flex-1" />
        <Segmented
          value={lang}
          ariaLabel={t('policies.endorsements.documentLanguage')}
          options={LANGUAGES.map((l) => ({ key: l, label: l.toUpperCase() }))}
          onChange={(key) => setParams({ lang: key }, { replace: true })}
        />
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 rounded-md bg-sky-600 px-3 py-2 text-small font-semibold text-white shadow-sm hover:bg-sky-700"
        >
          <Printer className="size-4" aria-hidden />
          {t('policies.endorsements.printNow')}
        </button>
      </div>
      <div className="px-4 py-6 print:p-0">
        {isLoading || !lines || !doc.ready ? (
          <Spinner label={t('common.loading')} />
        ) : !account ? (
          <EmptyState title={t('reinsurance.accounts.notFound')} />
        ) : (
          <article
            data-paper
            className="mx-auto max-w-[52rem] overflow-x-auto bg-white p-6 text-small text-slate-800 shadow-card sm:p-12 print:max-w-none print:overflow-visible print:p-0 print:shadow-none"
          >
            <h1 className="text-title font-semibold">{title}</h1>
            {account.state === 'cancelled' && (
              <p className="mt-1 font-semibold text-danger-700">
                {doc.t('reinsurance.accountStates.cancelled')}
              </p>
            )}
            <dl className="mt-6 grid gap-x-10 gap-y-3 sm:grid-cols-2">
              {[
                ['policies.endorsements.insurer', insurer?.legal_name ?? EM_DASH],
                [
                  'reinsurance.columns.treaty',
                  [account.treaty_name, account.treaty_reference].filter(Boolean).join(' · '),
                ],
                [
                  'reinsurance.columns.period',
                  `${formatDate(account.period_from, lang)} — ${formatDate(account.period_to, lang)}`,
                ],
                ['reinsurance.issue.dueOn', formatDate(account.due_on, lang)],
                ['reinsurance.accounts.issuedOn', formatDate(account.issued_at, lang)],
                ['policies.fields.currency', account.currency_code],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-caption text-slate-500">{doc.t(label!)}</dt>
                  <dd className="font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
            <table className="mt-8 w-full">
              <tbody>
                {groupLines(lines).map((g) => (
                  <tr key={g.item}>
                    <td className={cell}>{doc.t(`reinsurance.items.${g.item}`)}</td>
                    <td className={right}>{money(signOf(g.item) * totals[g.item])}</td>
                  </tr>
                ))}
                <tr className="font-semibold">
                  <td className="py-3 pr-4">
                    {doc.t('reinsurance.columns.balance')} ·{' '}
                    {doc.t(`reinsurance.printDirection.${directionOf(account.balance)}`)}
                  </td>
                  <td className="num py-3 text-end tabular-nums whitespace-nowrap">
                    {money(Math.abs(account.balance))} {account.currency_code}
                  </td>
                </tr>
              </tbody>
            </table>
            <h2 className="mt-8 mb-2 text-lead font-semibold">{doc.t('reinsurance.form.panel')}</h2>
            <table className="w-full">
              <tbody>
                {account.shares.map((s) => (
                  <tr key={s.entity_id}>
                    <td className={cell}>{s.name}</td>
                    <td className={right}>{formatPercent(s.share_pct / 100, lang)}</td>
                    <td className={right}>
                      {money(Math.abs(s.balance))} {account.currency_code}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {lines.length > 0 && (
              <>
                <h2 className="mt-8 mb-2 text-lead font-semibold">
                  {doc.t('reinsurance.issue.lines')}
                </h2>
                <table className="w-full text-caption">
                  <thead>
                    <tr className="text-start text-slate-500">
                      <th className={`${cell} text-start font-medium`}>
                        {doc.t('reinsurance.columns.line')}
                      </th>
                      <th className={`${right} font-medium`}>
                        {doc.t('reinsurance.columns.thisAccount')}
                      </th>
                      <th className={`${right} font-medium`}>
                        {doc.t('reinsurance.columns.inBalance', {
                          currency: account.currency_code,
                        })}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {groupLines(lines).flatMap((g) =>
                      g.lines.map((l) => (
                        <tr key={l.id}>
                          <td className={cell}>
                            {doc.t(`reinsurance.items.${g.item}`)}
                            {[l.claim_number ?? l.policy_number, l.description ?? l.entity_name]
                              .filter(Boolean)
                              .map((x) => ` · ${x}`)
                              .join('')}
                          </td>
                          <td className={right}>
                            {money(l.amount)} {l.currency_code}
                          </td>
                          <td className={right}>
                            {money(signOf(l.item) * (l.amount_treaty ?? 0))}
                          </td>
                        </tr>
                      )),
                    )}
                  </tbody>
                </table>
              </>
            )}
            {account.note && <p className="mt-6">{account.note}</p>}
          </article>
        )}
      </div>
    </div>
  )
}
