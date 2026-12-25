/** The bottom of the entry form, always in view: how far it is, whether both
 * sides agree, the two figures everyone looks at first, and Save. */

import { useTranslation } from 'react-i18next'
import { Calculator } from 'lucide-react'

import { Badge, Button } from '../../../components/ui'
import { formatAmount } from '../../../lib/format'
import { balances } from './entryAids'
import type { EntrySummary } from './entryAids'

export function EntryBar({
  summary,
  unitLabel,
  saving,
  canSave,
  onTotals,
  onSave,
}: {
  summary: EntrySummary | null
  /** «тыс. UZS» */
  unitLabel: string
  saving: boolean
  canSave: boolean
  /** null — there is no empty total to count. */
  onTotals: (() => void) | null
  onSave: () => void
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const agree = summary ? balances(summary) : null
  const figure = (label: string, n: number | null) =>
    n !== null && (
      <span className="text-small whitespace-nowrap text-slate-600">
        {label} <strong className="num font-semibold text-slate-800">{formatAmount(n, locale)}</strong>
      </span>
    )
  return (
    <div
      data-entry-bar
      className="sticky bottom-0 z-raised mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-t-xl border border-slate-200 bg-white px-4 py-3 shadow-pop phone:gap-x-3"
    >
      {summary && (
        <>
          <span className="text-small whitespace-nowrap text-slate-600">
            {t('fin.entry.filled', { n: summary.filled, total: summary.lines })}
          </span>
          {agree !== null && (
            <Badge tone={agree ? 'pos' : 'neg'}>
              {agree
                ? t('fin.entry.balanced')
                : t('fin.entry.unbalanced', { difference: formatAmount(Math.abs(summary.assets! - summary.funding!), locale) })}
            </Badge>
          )}
          {summary.warnings > 0 && <Badge tone="warn">{t('fin.entry.warnings', { count: summary.warnings })}</Badge>}
          <span className="hidden flex-wrap gap-x-5 gap-y-1 md:flex">
            {figure(t('fin.lines.total_assets'), summary.assets)}
            {figure(t('fin.lines.revenue'), summary.revenue)}
            {figure(t('fin.lines.net_profit'), summary.netProfit)}
            {(summary.assets ?? summary.revenue) !== null && <span className="text-caption text-slate-500">{unitLabel}</span>}
          </span>
        </>
      )}
      <span className="ml-auto flex justify-end gap-2">
        <Button variant="secondary" disabled={!onTotals} onClick={() => onTotals?.()}>
          <Calculator />
          <span className="phone:sr-only">{t('fin.entry.totals')}</span>
        </Button>
        <Button onClick={onSave} loading={saving} disabled={!canSave}>
          {t('fin.entry.save')}
        </Button>
      </span>
    </div>
  )
}
