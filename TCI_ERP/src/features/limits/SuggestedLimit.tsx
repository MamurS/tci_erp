/** The engine's suggested limit, in the request's currency. */

import { useTranslation } from 'react-i18next'

import { EM_DASH, formatAmount } from '../../lib/format'
import { useSuggestedInCurrency } from './useSuggestedInCurrency'

export function SuggestedLimit({
  amount,
  from,
  to,
  className = '',
}: {
  amount: number | string | null
  /** Null for a manual rating (0073): it recommends no limit. */
  from: string | null
  to: string
  className?: string
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const suggested = useSuggestedInCurrency(amount, from, to)

  if (suggested.original === null) return <span className={`num ${className}`}>{EM_DASH}</span>
  const original = `${formatAmount(suggested.original, locale)} ${from}`
  if (suggested.state === 'same' || suggested.state === 'loading')
    return <span className={`num ${className}`}>{original}</span>
  if (suggested.state === 'noRate') {
    return (
      <span className={className}>
        <span className="num">{original}</span>{' '}
        <span className="font-normal text-warn-500">
          {t('limits.suggestedNoRate', { currency: to })}
        </span>
      </span>
    )
  }
  return (
    <span className={`num ${className}`}>
      {t('limits.suggestedConverted', {
        converted: `${formatAmount(suggested.value ?? 0, locale)} ${to}`,
        original,
      })}
    </span>
  )
}
