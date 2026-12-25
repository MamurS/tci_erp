/**
 * An endorsement on paper, one A4 page: the policy, the parties, what changes,
 * from when, and the two signatures. A statement of the agreed change, not
 * contract wording — that is the insurer's own template. The browser prints
 * it or saves it as PDF.
 */

import { useEffect } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, Printer } from 'lucide-react'

import { EmptyState, Segmented, Spinner } from '../../../components/ui'
import { useFixedT } from '../../../i18n/useFixedT'
import { EM_DASH, formatDate, formatLongDate } from '../../../lib/format'
import { usePrintScale } from '../../account/uiScaleApi'
import { useInsurerProfile } from '../../wording/api'
import { usePolicy } from '../api'
import { usePolicyEndorsements } from './api'
import { ChangesTable } from './ChangesTable'

const LANGUAGES = ['ru', 'uz', 'en'] as const

export function EndorsementPrintPage() {
  usePrintScale()
  const { t, i18n } = useTranslation()
  const { id = '', endorsementId } = useParams()
  const [params, setParams] = useSearchParams()
  const asked = params.get('lang') ?? i18n.language.slice(0, 2)
  const lang = LANGUAGES.find((l) => l === asked) ?? 'ru'
  const doc = useFixedT(lang)
  const { data: policy, isLoading } = usePolicy(id)
  const { data: list, isLoading: loadingList } = usePolicyEndorsements(id)
  const { data: insurer } = useInsurerProfile()
  const endorsement = list?.find((e) => e.id === endorsementId)
  const back = `/policies/${id}?tab=endorsements`
  const title = endorsement && policy ? doc.t('policies.endorsements.documentTitle', { number: endorsement.endorsement_number, policy: policy.policy_number }) : ''

  useEffect(() => {
    if (title) document.title = title
  }, [title])

  return (
    <div className="min-h-screen bg-slate-100 print:bg-white">
      <style>{'@page { size: A4; margin: 20mm; } @media print { html, body { background: #fff !important; } }'}</style>
      <div className="sticky top-0 z-raised flex flex-wrap items-center gap-3 bg-accent-600 px-4 py-2 text-white print:hidden" data-brand-surface>
        <Link to={back} className="inline-flex items-center gap-2 rounded-md px-2 py-1 text-small text-white/85 hover:bg-white/10 hover:text-white">
          <ArrowLeft className="size-4" aria-hidden />
          {t('policies.form.backToPolicy')}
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
        {isLoading || loadingList || !doc.ready ? (
          <Spinner label={t('common.loading')} />
        ) : !policy || !endorsement ? (
          <EmptyState title={t('policies.endorsements.notFound')} />
        ) : (
          <article
            data-paper
            className="mx-auto max-w-[52rem] bg-white p-6 text-body text-slate-800 shadow-card sm:p-12 print:max-w-none print:p-0 print:shadow-none"
          >
            <h1 className="text-title font-semibold text-slate-800">{title}</h1>
            <p className="mt-1 text-small text-slate-600">
              {doc.t(endorsement.status === 'agreed' ? 'policies.endorsements.holds' : 'policies.endorsements.proposedFor', {
                date: formatDate(endorsement.in_force_from ?? endorsement.effective_date, lang),
              })}
            </p>
            <dl className="mt-8 grid gap-x-10 gap-y-4 sm:grid-cols-2">
              {[
                ['policies.endorsements.insurer', insurer?.legal_name ?? EM_DASH],
                ['policies.fields.policyholder', policy.legal_entities?.name ?? EM_DASH],
                ['policies.fields.policyNumber', policy.policy_number],
                ['policies.fields.period', `${formatDate(policy.inception_date, lang)} — ${formatDate(policy.expiry_date, lang)}`],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-caption text-slate-500">{doc.t(label)}</dt>
                  <dd className="font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
            <h2 className="mt-10 mb-2 text-title font-semibold">{doc.t('policies.endorsements.whatChanges')}</h2>
            <ChangesTable changes={endorsement.changes} currency={policy.currency_code} t={doc.t} locale={lang} />
            <p className="mt-6">
              <span className="text-slate-500">{doc.t('policies.endorsements.reason')}: </span>
              {endorsement.reason}
            </p>
            <p className="mt-6">{doc.t('policies.endorsements.restUnchanged')}</p>
            <div className="mt-16 grid gap-10 sm:grid-cols-2">
              {(['policies.endorsements.insurer', 'policies.fields.policyholder'] as const).map((label) => (
                <div key={label}>
                  <p className="font-semibold">{doc.t(label)}</p>
                  <div className="mt-12 border-t border-slate-400 pt-1 text-caption text-slate-500">
                    {doc.t('policies.endorsements.signature')}
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-10 text-caption text-slate-500">
              {doc.t('policies.endorsements.proposedAt', { date: formatLongDate(endorsement.proposed_at, lang) })}
            </p>
          </article>
        )}
      </div>
    </div>
  )
}
