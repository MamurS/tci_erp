/** The submissions by stage: what waits where, and for how long. */

import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import { formatAmount } from '../../lib/format'
import { requestAgeDays } from './machine'
import { board } from './pipeline'
import type { PipelineRow } from './pipeline'

export function SubmissionBoard({ rows }: { rows: readonly PipelineRow[] }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const nowIso = new Date().toISOString()
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5" data-submission-board>
      {board(rows).map(({ stage, rows: here }) => (
        <section key={stage} className="min-w-0 rounded-xl bg-slate-100/70 p-2" aria-label={t(`requests.stages.${stage}`)}>
          <h2 className="flex items-baseline justify-between gap-2 px-2 pt-1 pb-2 text-small font-semibold text-slate-700">
            <span className="min-w-0 wrap-anywhere">{t(`requests.stages.${stage}`)}</span>
            <span className="num text-slate-500">{here.length}</span>
          </h2>
          {!here.length && <p className="px-2 pb-2 text-caption text-slate-500">{t('requests.board.empty')}</p>}
          <ul className="flex flex-col gap-2">
            {here.map((r) => {
              const days = requestAgeDays(r.submitted_at, nowIso)
              return (
                <li key={r.id}>
                  <Link
                    to={`/requests/${r.id}`}
                    data-board-card
                    className="block rounded-lg border border-slate-200 bg-white p-3 shadow-card transition-colors hover:border-accent-600 focus-visible:outline-2 focus-visible:outline-accent-500"
                  >
                    <span className="block text-body font-semibold wrap-anywhere text-slate-900">{r.legal_entities?.name}</span>
                    <span className="mt-0.5 block text-caption text-slate-500 tabular-nums">{r.request_number}</span>
                    <span className="mt-2 block text-small text-slate-700">
                      {t('requests.board.buyers', { count: r.insurance_request_buyers?.length ?? 0 })}
                      {r.requested > 0 && (
                        <span className="num font-medium text-slate-900">
                          {' · '}
                          {formatAmount(r.requested, locale)} {r.currency_code ?? ''}
                        </span>
                      )}
                    </span>
                    {r.unidentified > 0 && (
                      <span className="mt-1 block text-caption text-slate-600">
                        <span aria-hidden className="mr-2 inline-block size-2 rounded-full bg-warn-500" />
                        {t('requests.board.unidentified', { count: r.unidentified })}
                      </span>
                    )}
                    <span className="mt-2 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                      <span className="text-caption font-medium text-slate-700">{t(`requests.statuses.${r.status}`)}</span>
                      {days !== null && <span className="text-caption text-slate-500">{t('requests.board.days', { count: days })}</span>}
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}
