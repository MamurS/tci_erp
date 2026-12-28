import { useTranslation } from 'react-i18next'

import { formatCompact, formatDate } from '../../../lib/format'
import type { Signal } from './model'

/** A signal as one sentence with its figures. */
export function useSignalText(): (s: Pick<Signal, 'key' | 'params'>) => string {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  return ({ key, params: p }) => {
    if (key === 'statements_old' && !p.period_end) return t('limits.signals.points.statements_none')
    return t(`limits.signals.points.${key}`, {
      ...p,
      amount: typeof p.amount_uzs === 'number' ? `${formatCompact(p.amount_uzs, locale)} UZS` : '',
      date: typeof p.period_end === 'string' ? formatDate(p.period_end, locale) : '',
    })
  }
}
