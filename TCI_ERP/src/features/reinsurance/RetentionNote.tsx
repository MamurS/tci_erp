/** Beside a limit decision: what the limit leaves with the company after the
 * treaties. It informs and stops nothing. */

import { useTranslation } from 'react-i18next'

import { HumanAmount } from '../../components/ui'
import { useReinsurancePreflight } from './api'

export function RetentionNote(props: Parameters<typeof useReinsurancePreflight>[0]) {
  const { t } = useTranslation()
  const { data } = useReinsurancePreflight(props)
  if (!data?.has_treaties || data.gross_uzs <= 0) return null
  const alert =
    data.over_capacity_uzs > 0
      ? { key: 'overCapacity', value: data.over_capacity_uzs }
      : data.excluded_uzs > 0
        ? {
            key: data.exclusion === 'payment_terms' ? 'excludedTerms' : 'excludedCountry',
            value: data.excluded_uzs,
          }
        : data.unattached_uzs > 0
          ? { key: 'unattached', value: data.unattached_uzs }
          : null
  return (
    <div className="flex flex-col gap-2" data-retention>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="text-small font-medium text-slate-700">{t('reinsurance.note.title')}</span>
        <span className="text-small text-slate-700">
          <HumanAmount
            value={data.net_uzs}
            currency="UZS"
            className="font-semibold text-slate-800"
          />{' '}
          {t('reinsurance.note.of')} <HumanAmount value={data.gross_uzs} currency="UZS" />
        </span>
      </div>
      <div aria-hidden className="flex h-2 overflow-hidden rounded-full bg-slate-100">
        <span
          className="bg-accent-600"
          style={{ width: `${(data.ceded_uzs / data.gross_uzs) * 100}%` }}
        />
        <span className="flex-1 bg-warning-300" />
      </div>
      <p className={`text-caption ${alert ? 'text-warning-700' : 'text-slate-600'}`}>
        {alert ? (
          <>
            {t(`reinsurance.note.${alert.key}`)} <HumanAmount value={alert.value} currency="UZS" />
          </>
        ) : (
          <>
            {t('reinsurance.note.before')}{' '}
            <HumanAmount value={data.net_before_uzs} currency="UZS" />
          </>
        )}
        {data.missing_rates > 0 && (
          <> {t('groups.preflight.missingRates', { count: data.missing_rates })}</>
        )}
      </p>
    </div>
  )
}
