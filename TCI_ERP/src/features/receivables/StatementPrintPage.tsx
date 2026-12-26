/** The reconciliation statement on A4, with a signature line for each side.
 * The browser saves it as PDF. */

import { ArrowLeft, Printer } from 'lucide-react'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams, useSearchParams } from 'react-router-dom'

import { EmptyState, Segmented, Spinner } from '../../components/ui'
import { useFixedT } from '../../i18n/useFixedT'
import { EM_DASH, formatAmount, formatDate } from '../../lib/format'
import { usePrintScale } from '../account/uiScaleApi'
import { useStatements } from './api'
import { owedBy, runningBalances } from './model'

const LANGUAGES = ['ru', 'uz', 'en'] as const

export function StatementPrintPage({ client = false }: { client?: boolean }) {
  usePrintScale()
  const { t, i18n } = useTranslation()
  const { statementId = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const asked = params.get('lang') ?? i18n.resolvedLanguage
  const lang = LANGUAGES.find((l) => l === asked) ?? 'ru'
  const doc = useFixedT(lang)
  const { data, isLoading } = useStatements(client)
  const s = data?.find((x) => x.id === statementId)
  const title = s ? `${doc.t('receivables.print.title')} ${s.statement_number}` : ''
  useEffect(() => {
    if (title) document.title = title
  }, [title])
  const money = (v: number) => (v === 0 ? EM_DASH : formatAmount(v, lang, 2))
  const cell = 'border-b border-slate-200 py-2 pr-4 align-top last:pr-0'
  const right = `${cell} num text-end tabular-nums whitespace-nowrap`
  const balances = s ? runningBalances(s.figures) : []
  const insurerName = s?.insurer_name ?? doc.t('policies.endorsements.insurer')

  return (
    <div className="min-h-screen bg-slate-100 print:bg-white">
      <style>
        {
          '@page { size: A4; margin: 18mm; } @media print { html, body { background: #fff !important; } tr, .signatures { break-inside: avoid; } }'
        }
      </style>
      <div
        className="sticky top-0 z-raised flex flex-wrap items-center gap-3 bg-accent-600 px-4 py-2 text-white print:hidden"
        data-brand-surface
      >
        <Link
          to={`${client ? '/portal/premium' : '/premium'}/statements/${statementId}`}
          className="inline-flex items-center gap-2 rounded-md px-2 py-1 text-small text-white/85 hover:bg-white/10 hover:text-white"
        >
          <ArrowLeft className="size-4" aria-hidden />
          {t('receivables.print.back')}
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
        {isLoading || !doc.ready ? (
          <Spinner label={t('common.loading')} />
        ) : !s ? (
          <EmptyState title={t('receivables.statement.notFound')} />
        ) : (
          <article
            data-paper
            className="mx-auto max-w-[52rem] overflow-x-auto bg-white p-6 text-small text-slate-800 shadow-card sm:p-12 print:max-w-none print:overflow-visible print:p-0 print:shadow-none"
          >
            <h1 className="text-title font-semibold">{title}</h1>
            <p className="mt-1">
              {formatDate(s.period_from, lang)} — {formatDate(s.period_to, lang)} ·{' '}
              {s.currency_code}
            </p>
            {s.status === 'cancelled' && (
              <p className="mt-1 font-semibold text-danger-700">
                {doc.t('receivables.statuses.cancelled')}
              </p>
            )}
            <p className="mt-6">
              {doc.t('receivables.print.intro', { insurer: insurerName, policyholder: s.entity_name })}
            </p>
            <table className="mt-6 w-full">
              <thead>
                <tr className="text-slate-500">
                  {(['date', 'document'] as const).map((k) => (
                    <th key={k} className={`${cell} text-start font-medium`}>
                      {doc.t(`receivables.columns.${k}`)}
                    </th>
                  ))}
                  {(['billed', 'received', 'balance'] as const).map((k) => (
                    <th key={k} className={`${right} font-medium`}>
                      {doc.t(`receivables.columns.${k}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="font-semibold">
                  <td className={cell}>{formatDate(s.period_from, lang)}</td>
                  <td className={cell} colSpan={3}>
                    {doc.t('receivables.statement.opening')}
                  </td>
                  <td className={right}>{formatAmount(s.figures.opening, lang, 2)}</td>
                </tr>
                {s.figures.lines.map((l, i) => (
                  <tr key={i}>
                    <td className={`${cell} whitespace-nowrap`}>{formatDate(l.on, lang)}</td>
                    <td className={cell}>
                      {[doc.t(`receivables.lineKinds.${l.kind}`), l.document]
                        .filter(Boolean)
                        .join(' ')}
                      <span className="block text-caption text-slate-500">{l.policy_number}</span>
                    </td>
                    <td className={right}>{money(l.debit)}</td>
                    <td className={right}>{money(l.credit)}</td>
                    <td className={right}>{formatAmount(balances[i] ?? 0, lang, 2)}</td>
                  </tr>
                ))}
                <tr className="font-semibold">
                  <td className={cell} colSpan={2}>
                    {doc.t('receivables.statement.closing')}
                  </td>
                  <td className={right}>{money(s.figures.debit)}</td>
                  <td className={right}>{money(s.figures.credit)}</td>
                  <td className={right}>{formatAmount(s.figures.closing, lang, 2)}</td>
                </tr>
              </tbody>
            </table>
            <p className="mt-6 text-body font-semibold" data-print-result>
              {doc.t(`receivables.print.${owedBy(s.closing_balance)}`, {
                date: formatDate(s.period_to, lang),
                insurer: insurerName,
                policyholder: s.entity_name,
                amount: `${formatAmount(Math.abs(s.closing_balance), lang, 2)} ${s.currency_code}`,
              })}
            </p>
            {s.note && <p className="mt-4 whitespace-pre-line">{s.note}</p>}
            <p className="mt-6">{doc.t('receivables.print.answer')}</p>
            <div className="signatures mt-10 grid grid-cols-2 gap-12">
              {[insurerName, s.entity_name].map((name, i) => (
                <div key={i}>
                  <p className="font-semibold">{name}</p>
                  <p className="mt-12 border-t border-slate-400 pt-2 text-caption text-slate-500">
                    {doc.t('receivables.print.signature')}
                  </p>
                </div>
              ))}
            </div>
          </article>
        )}
      </div>
    </div>
  )
}
