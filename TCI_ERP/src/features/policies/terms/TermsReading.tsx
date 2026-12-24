/**
 * «Что это значит»: the terms in money, live while they are typed — the
 * year's premium and how much of it the minimum guarantees, the liability as a
 * multiple of it, and what would be paid on a loss, step by step. An aid: the
 * claim itself is computed by the database.
 */

import { AlertTriangle, CircleDashed } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { AmountInput, Field, Meter } from '../../../components/ui'
import { parseAmount } from '../../../components/ui/amount'
import { EM_DASH, formatAmount, formatPercent, formatRate } from '../../../lib/format'
import { LOSS_SIZES, exampleClaim, exampleLosses, readTerms, termsColumns } from './model'
import type { LossSize, TermsColumns, TermsDraft } from './model'

export function TermsReading({
  draft,
  baseline,
  warnings = [],
  missing = [],
}: {
  draft: TermsDraft
  /** The terms these ones follow: the premium is compared with theirs. */
  baseline?: TermsDraft | null
  /** Worth a second look; nothing here stops saving. A minimum above the
   * expected premium is left out by the callers: the meter says it. */
  warnings?: readonly string[]
  /** What is still empty, by name. */
  missing?: readonly string[]
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.language
  const terms = useMemo(() => termsColumns(draft), [draft])
  const reading = readTerms(terms)
  const before = baseline ? readTerms(termsColumns(baseline)) : null
  const ccy = draft.currency_code
  const money = (v: number | null) => (v === null ? EM_DASH : `${formatAmount(v, locale)} ${ccy}`)
  const change =
    before?.premiumBase && reading.premiumBase !== null && baseline?.currency_code === ccy
      ? reading.premiumBase / before.premiumBase - 1
      : null
  const alerts = [...warnings, ...(terms.max_liability_premium_multiple !== null && reading.liability === null ? [t('policies.studio.multipleNeedsMinimum')] : [])]

  return (
    <div className="flex min-w-0 flex-col gap-5" data-terms-reading>
      <section>
        <p className="text-small text-slate-600">{t('policies.studio.yearPremium')}</p>
        <p
          className={`font-display text-display leading-tight font-bold wrap-anywhere tabular-nums ${reading.premiumBase === null ? 'text-slate-500' : 'text-accent-700'}`}
          aria-live="polite"
          data-year-premium
        >
          {money(reading.premiumBase)}
        </p>
        <p className="text-small text-slate-600">
          {reading.expectedPremium === null
            ? t('policies.studio.premiumNeeds')
            : t('policies.studio.premiumHow', {
                rate: formatRate(Number(terms.premium_rate_pct), locale),
                turnover: money(terms.estimated_annual_turnover),
              })}
        </p>
        {change !== null && (
          <p className="mt-1 text-small font-medium text-slate-800" data-premium-change>
            {Math.abs(change) < 0.0005
              ? t('policies.studio.samePremium')
              : t(change > 0 ? 'policies.studio.morePremium' : 'policies.studio.lessPremium', {
                  pct: formatPercent(Math.abs(change), locale),
                  before: money(before!.premiumBase),
                })}
          </p>
        )}
      </section>

      <section className="flex flex-col gap-4 border-t border-slate-100 pt-4">
        <Meter
          label={t('policies.terms.minimumPremium')}
          value={reading.minimumPremium}
          cap={reading.expectedPremium}
          tone={reading.minimumShare === null ? 'unknown' : 'ok'}
          figure={money(reading.minimumPremium)}
          note={
            reading.minimumShare === null
              ? undefined
              : reading.minimumShare > 1
                ? t('policies.studio.minimumAbove')
                : t('policies.studio.minimumShare', { pct: formatPercent(reading.minimumShare, locale, 0) })
          }
        />
        <Line label={t('policies.terms.maxLiability')} value={money(reading.liability)}>
          {reading.liabilityMultiple !== null &&
            t('policies.studio.liabilityTimes', { n: formatAmount(reading.liabilityMultiple, locale, 1) })}
        </Line>
      </section>

      <Example terms={terms} currency={ccy} />

      {(alerts.length > 0 || missing.length > 0) && (
        <section className="flex flex-col gap-2 border-t border-slate-100 pt-4 text-small">
          {missing.length > 0 && (
            <p className="flex items-start gap-2 text-slate-700">
              <CircleDashed className="mt-0.5 size-4 shrink-0 text-slate-500" aria-hidden />
              <span>
                <span className="font-semibold">{t('policies.studio.missing')}</span> {missing.join(', ')}
              </span>
            </p>
          )}
          {alerts.map((a) => (
            <p key={a} className="flex items-start gap-2 text-slate-700">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning-500" aria-hidden />
              <span>{a}</span>
            </p>
          ))}
        </section>
      )}
    </div>
  )
}

function Line({ label, value, children }: { label: string; value: string; children?: ReactNode }) {
  return (
    <div>
      <p className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-small">
        <span className="font-medium text-slate-700">{label}</span>
        <span className="font-semibold text-slate-900 tabular-nums">{value}</span>
      </p>
      {children && <p className="text-caption text-slate-600">{children}</p>}
    </div>
  )
}

/** «If a buyer does not pay…»: three sizes to press, or a figure of one's own. */
function Example({ terms, currency }: { terms: TermsColumns; currency: string }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.language
  const losses = exampleLosses(terms)
  const [size, setSize] = useState<LossSize>('usual')
  const [typed, setTyped] = useState<string | null>(null)
  const loss = typed !== null ? (parseAmount(typed) ?? 0) : (losses[size] ?? losses.usual ?? 0)
  const trace = exampleClaim(terms, loss, currency)
  const money = (v: number) => `${formatAmount(v, locale)} ${currency}`
  if (terms.insured_percentage === null || (typed === null && loss === 0)) return null

  const belowNql = terms.nql_amount !== null && loss < terms.nql_amount
  let previous = loss
  const steps = (trace?.steps ?? []).slice(1).flatMap((s) => {
    const taken = previous - s.amount
    previous = s.amount
    return taken > 0 ? [{ key: s.key, taken }] : []
  })

  return (
    <section className="flex flex-col gap-3 border-t border-slate-100 pt-4" data-example-loss>
      <h3 className="text-body font-semibold text-slate-900">{t('policies.studio.example')}</h3>
      <div role="group" aria-label={t('policies.studio.example')} className="flex flex-wrap gap-2">
        {LOSS_SIZES.filter((s) => losses[s]).map((s) => {
          const on = typed === null && size === s
          return (
            <button
              key={s}
              type="button"
              aria-pressed={on}
              onClick={() => {
                setSize(s)
                setTyped(null)
              }}
              className={`inline-flex min-h-7 items-center rounded-full border px-3 text-caption font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-500 ${
                on ? 'border-accent-600 bg-accent-50 text-accent-700' : 'border-slate-300 bg-white text-slate-700 hover:border-slate-500'
              }`}
            >
              {t(`policies.studio.losses.${s}`)}
            </button>
          )
        })}
      </div>
      <Field label={t('policies.studio.lossAmount')}>
        <AmountInput value={typed ?? String(loss)} onChange={setTyped} decimals={0} suffix={currency || undefined} />
      </Field>
      {trace && loss > 0 && (
        <dl className="flex flex-col gap-1 text-small">
          {belowNql ? (
            <div className="text-slate-600">{t('policies.studio.belowNql')}</div>
          ) : (
            steps.map((s) => (
              <div key={s.key} className="flex items-baseline justify-between gap-4 text-slate-600">
                <dt className="min-w-0">{t(`policies.studio.steps.${s.key.split('.').pop()}`)}</dt>
                <dd className="shrink-0 tabular-nums">−{money(s.taken)}</dd>
              </div>
            ))
          )}
          <div className="mt-1 flex items-baseline justify-between gap-4 border-t border-slate-200 pt-2 font-semibold text-slate-900">
            <dt>{t('policies.studio.wePay')}</dt>
            <dd className="tabular-nums" data-example-payable>
              {money(trace.payable)}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 text-slate-600">
            <dt>{t('policies.studio.theyBear')}</dt>
            <dd className="tabular-nums">{money(loss - trace.payable)}</dd>
          </div>
        </dl>
      )}
    </section>
  )
}
