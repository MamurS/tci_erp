import { useTranslation } from 'react-i18next'

import { formatAmount, formatPercent } from '../../lib/format'
import type { Treaty } from './model'

/** The terms of a treaty in one line, as an underwriter would say them. */
export function useTermsLine(): (t: Treaty) => string {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  return (r) => {
    const money = (v: number) => `${formatAmount(v, locale, 0)} ${r.currency_code}`
    const pct = (v: number) => formatPercent(v / 100, locale)
    if (r.kind === 'quota_share' && r.cession_pct !== null && r.max_buyer_liability !== null)
      return t('reinsurance.termsLine.quota_share', {
        cession: pct(r.cession_pct),
        capacity: money(r.max_buyer_liability),
      })
    if (r.kind === 'stop_loss' && r.sl_attachment_pct !== null && r.sl_limit_pct !== null)
      return t('reinsurance.termsLine.stop_loss', {
        from: pct(r.sl_attachment_pct),
        to: pct(r.sl_attachment_pct + r.sl_limit_pct),
      })
    const top = r.layers.at(-1)
    if (r.kind === 'excess_of_loss' && top)
      return t('reinsurance.termsLine.excess_of_loss', {
        from: money(r.layers[0]!.retention),
        to: money(top.retention + top.layer_limit),
      })
    return t('reinsurance.gaps.terms')
  }
}
