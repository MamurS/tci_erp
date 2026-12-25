/** The two pictures of a tariff: where the offered rate stands on the line,
 * and what the recommended rate is made of. */

import { useTranslation } from 'react-i18next'

import { formatRate } from '../../lib/format'
import { rateParts, rateScale } from './model'
import type { Part, Tariff } from './model'

/** Three zones from zero: a loss, no profit, enough — and a mark at the offered rate. */
export function RateScale({ tariff }: { tariff: Tariff }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const at = rateScale(tariff)
  if (!at) return null
  const pct = (v: number) => `${v * 100}%`
  return (
    <div
      role="img"
      aria-label={t('tariff.scale.label', {
        even: formatRate(tariff.break_even_rate, locale),
        technical: formatRate(tariff.technical_rate, locale),
        offered: formatRate(tariff.offered_rate, locale),
      })}
      data-rate-scale
    >
      <div className="relative py-2">
        <div className="flex h-3 overflow-hidden rounded-full">
          <span className="bg-danger-200" style={{ width: pct(at.even) }} />
          <span className="bg-warning-200" style={{ width: pct(at.technical - at.even) }} />
          <span className="flex-1 bg-success-200" />
        </div>
        {at.offered !== null && (
          <span
            className="absolute inset-y-0 w-1 -translate-x-1/2 rounded-full bg-slate-800 ring-2 ring-white transition-[left] duration-300 motion-reduce:transition-none"
            style={{ left: `clamp(2px, ${pct(at.offered)}, calc(100% - 2px))` }}
          />
        )}
      </div>
      <dl className="mt-1 flex flex-col gap-1 text-small" aria-hidden>
        {(['offered', 'even', 'technical'] as const).map((k) => (
          <div key={k} className="flex items-baseline justify-between gap-4">
            <dt className="flex min-w-0 items-center gap-2 text-slate-700">
              <span className="flex w-2 shrink-0 justify-center">
                <span className={`rounded-full ${k === 'offered' ? 'h-3 w-1 bg-slate-800' : k === 'even' ? 'size-2 bg-warning-400' : 'size-2 bg-success-500'}`} />
              </span>
              {t(`tariff.scale.${k}`)}
            </dt>
            <dd className={`shrink-0 tabular-nums ${k === 'offered' ? 'font-semibold text-slate-800' : 'text-slate-800'}`}>
              {formatRate(k === 'offered' ? tariff.offered_rate : k === 'even' ? tariff.break_even_rate : tariff.technical_rate, locale)}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

const FILL: Record<Part, string> = {
  loss: 'bg-accent-700',
  safety: 'bg-accent-500',
  reinsurance: 'bg-accent-300',
  expenses: 'bg-slate-500',
  acquisition: 'bg-slate-400',
  profit: 'bg-success-500',
  floor: 'bg-warning-400',
}

export function RateParts({ tariff }: { tariff: Tariff }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const parts = rateParts(tariff.parts)
  if (parts.length === 0) return null
  return (
    <div className="flex flex-col gap-3" data-rate-parts>
      <div className="flex h-3 gap-0.5 overflow-hidden rounded-full" aria-hidden>
        {parts.map((p) => (
          <span key={p.part} className={FILL[p.part]} style={{ width: `${p.share * 100}%` }} />
        ))}
      </div>
      <dl className="flex flex-col gap-2 text-small">
        {parts.map((p) => (
          <div key={p.part} className="flex items-baseline justify-between gap-4">
            <dt className="flex min-w-0 items-baseline gap-2 text-slate-700">
              <span aria-hidden className={`size-2 shrink-0 rounded-full ${FILL[p.part]}`} />
              {t(`tariff.parts.${p.part}`)}
            </dt>
            <dd className="shrink-0 text-slate-800 tabular-nums">{formatRate(p.rate, locale)}</dd>
          </div>
        ))}
        <div className="mt-1 flex items-baseline justify-between gap-4 border-t border-slate-200 pt-2 font-semibold text-slate-800">
          <dt>{t('tariff.recommended')}</dt>
          <dd className="tabular-nums">{formatRate(tariff.technical_rate, locale)}</dd>
        </div>
      </dl>
    </div>
  )
}
