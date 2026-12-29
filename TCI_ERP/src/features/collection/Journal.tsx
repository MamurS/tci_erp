/** What was done, newest first: the steps people recorded and the changes the
 * case went through. */

import { Eye } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { formatAmount, formatDate } from '../../lib/format'
import type { CollectionStep } from './model'

export function Journal({
  steps,
  currency,
  portal = false,
}: {
  steps: readonly Pick<CollectionStep, 'id' | 'kind' | 'happened_on' | 'note' | 'amount' | 'detail' | 'shared'>[]
  currency: string
  /** The policyholder's own reading: no mark of what is shared. */
  portal?: boolean
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const said = (s: Pick<CollectionStep, 'kind' | 'detail'>): string | null => {
    const d = s.detail as Record<string, string | undefined>
    switch (s.kind) {
      case 'stage':
        return `${t(`collection.stages.${d.from}`)} → ${t(`collection.stages.${d.to}`)}`
      case 'opened':
      case 'conduct':
        if (portal) return d.agent ?? t(`collection.portal.${d.conducted_by === 'policyholder' ? 'policyholder' : 'insurer'}`)
        return d.agent ?? t(`collection.conductors.${d.conducted_by}`)
      case 'limitation':
        return `${formatDate(d.from, locale)} → ${formatDate(d.to, locale)}`
      case 'plan':
        return t('collection.plan.logged', {
          count: Number(d.payments),
          amount: `${formatAmount(Number(d.total), locale)} ${currency}`,
        })
      case 'claim':
        return d.claim_number ?? null
      case 'closed':
        return t(`collection.outcomes.${d.outcome}`)
      default:
        return d.reference ?? null
    }
  }
  return (
    <ol>
      {steps.map((s) => (
        <li
          key={s.id}
          className="flex flex-col gap-1 border-b border-slate-100 py-3 text-small first:pt-0 last:border-0 last:pb-0 sm:flex-row sm:gap-6"
        >
          <span className="w-28 shrink-0 text-slate-500 tabular-nums">{formatDate(s.happened_on, locale)}</span>
          <span className="min-w-0 flex-1 wrap-anywhere">
            <span className="font-medium text-slate-800">{t(`collection.kinds.${s.kind}`)}</span>
            {s.amount !== null && (
              <span className="font-semibold tabular-nums">{` · ${formatAmount(s.amount, locale, 2)} ${currency}`}</span>
            )}
            {said(s) && <span className="text-slate-600">{` · ${said(s)}`}</span>}
            {s.note && <span className="mt-1 block whitespace-pre-line text-slate-700">{s.note}</span>}
            {!portal && s.shared && (
              <span className="mt-1 flex items-center gap-1 text-caption text-slate-500">
                <Eye className="size-4" aria-hidden />
                {t('collection.sharedMark')}
              </span>
            )}
          </span>
        </li>
      ))}
    </ol>
  )
}
