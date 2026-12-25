/** Shared pieces of the reinsurance screens: the state badge, the split of a
 * buyer's risk as one bar with its figures in words, the layers as a tower. */

import { useTranslation } from 'react-i18next'

import { Badge } from '../../components/ui'
import type { BadgeTone } from '../../components/ui'
import { formatAmount } from '../../lib/format'
import type { AccountState } from './accounts'
import { directionOf } from './accounts'
import type { TreatyState } from './model'

const STATE_TONE: Record<TreatyState, BadgeTone> = {
  draft: 'neutral',
  upcoming: 'accent',
  active: 'pos',
  expired: 'neutral',
  terminated: 'neg',
  discarded: 'neutral',
}

export function TreatyStateBadge({ state }: { state: TreatyState }) {
  const { t } = useTranslation()
  return <Badge tone={STATE_TONE[state]}>{t(`reinsurance.states.${state}`)}</Badge>
}

const ACCOUNT_TONE: Record<AccountState, BadgeTone> = {
  open: 'accent',
  part_paid: 'accent',
  overdue: 'neg',
  settled: 'pos',
  cancelled: 'neutral',
}
export function AccountStateBadge({ state }: { state: AccountState }) {
  const { t } = useTranslation()
  return <Badge tone={ACCOUNT_TONE[state]}>{t(`reinsurance.accountStates.${state}`)}</Badge>
}

/** An amount with who pays it, never a bare minus. */
export function BalanceText({ value, currency }: { value: number; currency: string }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  return (
    <>
      <span className="font-semibold text-slate-800 tabular-nums">
        {formatAmount(Math.abs(value), locale, 2)} {currency}
      </span>
      <span className="block text-caption font-normal text-slate-600">
        {t(`reinsurance.direction.${directionOf(value)}`)}
      </span>
    </>
  )
}

const PARTS = [
  { key: 'quotaShare', fill: 'bg-accent-600' },
  { key: 'excess', fill: 'bg-accent-300' },
  { key: 'net', fill: 'bg-warning-300' },
] as const

/** Quota share · excess of loss · what stays with us, on one scale. */
export function SplitBar({
  quotaShare,
  excess,
  net,
}: {
  quotaShare: number
  excess: number
  net: number
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const total = quotaShare + excess + net
  const value = { quotaShare, excess, net }
  const label = PARTS.filter((p) => value[p.key] > 0)
    .map((p) => `${t(`reinsurance.split.${p.key}`)} ${formatAmount(value[p.key], locale, 0)}`)
    .join(' · ')
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div
        role="img"
        aria-label={label}
        title={label}
        className="flex h-2 overflow-hidden rounded-full bg-slate-100"
      >
        {total > 0 &&
          PARTS.map((p) => (
            <span
              key={p.key}
              className={p.fill}
              style={{ width: `${(value[p.key] / total) * 100}%` }}
            />
          ))}
      </div>
    </div>
  )
}

/** What the colours of the bars above mean, once per list. */
export function SplitLegend() {
  const { t } = useTranslation()
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1 text-caption text-slate-600">
      {PARTS.map((p) => (
        <li key={p.key} className="flex items-center gap-2">
          <span aria-hidden className={`size-3 rounded-full ${p.fill}`} />
          {t(`reinsurance.split.${p.key}`)}
        </li>
      ))}
    </ul>
  )
}

/** The layers of an excess of loss, the highest on top, our retention below. */
export function LayerTower({
  layers,
  currency,
}: {
  layers: readonly { retention: number; layer_limit: number }[]
  currency: string
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const money = (v: number) => `${formatAmount(v, locale, 0)} ${currency}`
  if (!layers.length) return null
  return (
    <ol className="flex flex-col gap-1" aria-label={t('reinsurance.layers.title')}>
      {[...layers].reverse().map((l, i) => (
        <li
          key={i}
          className="flex flex-wrap items-baseline justify-between gap-x-4 rounded-md bg-accent-100 px-4 py-3 text-small"
        >
          <span className="font-medium text-slate-800">
            {t('reinsurance.layers.name', { number: layers.length - i })}
          </span>
          <span className="text-slate-700 tabular-nums">
            {t('reinsurance.layers.reach', {
              limit: money(l.layer_limit),
              retention: money(l.retention),
            })}
          </span>
        </li>
      ))}
      <li className="flex flex-wrap items-baseline justify-between gap-x-4 rounded-md bg-warning-100 px-4 py-3 text-small">
        <span className="font-medium text-slate-800">{t('reinsurance.split.net')}</span>
        <span className="text-slate-700 tabular-nums">
          {t('reinsurance.layers.upTo', { amount: money(layers[0]!.retention) })}
        </span>
      </li>
    </ol>
  )
}
