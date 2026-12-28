/** How far a limit is used: the share as a bar, and in words where a share
 * would mislead (nothing reported, above the limit, the limit withdrawn). */

import { useTranslation } from 'react-i18next'

import { EM_DASH, formatAmount } from '../../lib/format'
import { DEBT_RULES, usedShare } from './model'
import type { BuyerDebt } from './model'

export function DebtUse({ debt }: { debt: BuyerDebt }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  if (debt.outstanding === null) return <span className="text-slate-500">{t('debt.silent')}</span>
  if (debt.cover === null) return <span className="text-slate-600">{t(`limits.outcomes.${debt.outcome ?? 'revoked'}`)}</span>
  const over = debt.over_limit ?? 0
  const share = usedShare(debt)
  if (share === null) return over > 0 ? <span className="text-warn-500">{t('debt.noCover')}</span> : <>{EM_DASH}</>
  const tone = over > 0 ? 'bg-danger-400' : share >= DEBT_RULES.high ? 'bg-warn-500' : 'bg-accent-400'
  return (
    <span className="flex min-w-0 flex-col gap-1" data-debt-use={over > 0 ? 'over' : 'within'}>
      <span className="flex items-center gap-2">
        <span aria-hidden className="h-2 min-w-8 flex-1 overflow-hidden rounded-full bg-slate-100">
          <span className={`block h-full rounded-full ${tone}`} style={{ width: `${Math.min(share, 1) * 100}%` }} />
        </span>
        <span className="num shrink-0 tabular-nums">{Math.round(share * 100)}%</span>
      </span>
      {over > 0 && (
        <span className="text-caption text-danger-700">
          {t('debt.over', { amount: `${formatAmount(over, locale, 0)} ${debt.currency_code}` })}
        </span>
      )}
    </span>
  )
}

/** The debt with what is past due of it and how it moved since the report before. */
export function DebtAmount({ debt }: { debt: BuyerDebt }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  if (debt.outstanding === null) return <>{EM_DASH}</>
  const move = debt.before_amount === null ? 0 : debt.outstanding - debt.before_amount
  return (
    <>
      <span className="block font-semibold text-slate-800">
        {formatAmount(debt.outstanding, locale, 0)} {debt.currency_code}
      </span>
      {(debt.overdue ?? 0) > 0 && (
        <span className="block text-caption text-danger-700">
          {t('debt.pastDue', { amount: formatAmount(debt.overdue, locale, 0) })}
        </span>
      )}
      {move !== 0 && (
        <span className="block text-caption text-slate-500" title={t(move > 0 ? 'debt.grew' : 'debt.fell')}>
          <span aria-hidden>{move > 0 ? '↑' : '↓'} </span>
          <span className="sr-only">{t(move > 0 ? 'debt.grew' : 'debt.fell')} </span>
          {formatAmount(Math.abs(move), locale, 0)}
        </span>
      )}
    </>
  )
}
