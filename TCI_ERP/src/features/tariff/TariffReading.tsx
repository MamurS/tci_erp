/** Beside a terms form: does the rate being typed pay for the risk? Follows
 * the typing; the recommended figures are taken by pressing them. */

import { useTranslation } from 'react-i18next'

import { Badge, Button } from '../../components/ui'
import { formatAmount, formatRate } from '../../lib/format'
import { sameFigure } from '../policies/terms/model'
import type { TermsDraft } from '../policies/terms/model'
import { useTariff } from './api'
import { VERDICT_TONE } from './model'
import type { TariffScope } from './model'
import { RateScale } from './parts'

export function TariffReading({
  scope,
  id,
  draft,
  onChange,
}: {
  scope: TariffScope
  id: string | undefined
  draft: TermsDraft
  /** Left out where the rate is not among the fields. */
  onChange?: (patch: Partial<TermsDraft>) => void
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const { data } = useTariff(scope, id, draft)
  if (!data) return null
  const rate = data.technical_rate === null ? null : String(data.technical_rate)
  const minimum = data.minimum_premium === null ? null : String(data.minimum_premium)
  return (
    <section className="flex flex-col gap-3 border-t border-slate-100 pt-4" data-tariff-reading>
      <h3 className="flex flex-wrap items-center justify-between gap-2 text-body font-semibold text-slate-800">
        {t('tariff.question')}
        {data.verdict && <Badge tone={VERDICT_TONE[data.verdict]}>{t(`tariff.verdicts.${data.verdict}`)}</Badge>}
      </h3>
      {data.missing.length > 0 ? (
        <p className="text-small text-slate-600">
          {t('tariff.missing', { terms: data.missing.map((m) => t(`requests.terms.${m}`)).join(', ') })}
        </p>
      ) : (
        <>
          <RateScale tariff={data} />
          {onChange && rate && minimum && (
            <div className="flex flex-wrap gap-2">
              {!sameFigure(draft.premium_rate_pct, rate) && (
                <Button size="sm" variant="secondary" className="h-auto min-h-8 !whitespace-normal" onClick={() => onChange({ premium_rate_pct: rate })}>
                  {t('tariff.takeRate', { rate: formatRate(rate, locale) })}
                </Button>
              )}
              {!sameFigure(draft.minimum_premium, minimum) && Number(minimum) > 0 && (
                <Button size="sm" variant="secondary" className="h-auto min-h-8 !whitespace-normal" onClick={() => onChange({ minimum_premium: minimum })}>
                  {t('tariff.takeMinimum', { amount: `${formatAmount(Number(minimum), locale, 0)} ${data.currency ?? ''}` })}
                </Button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  )
}
