/** Admin › «Курсы валют»: the rate every amount in UZS uses today, how it
 * moved, and whether the daily update works. */

import { RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

import { Badge, Button, COL, Callout, Card, EmptyState, SectionTitle, Segmented, Skeleton, SkeletonRows, Table } from '../../components/ui'
import { EM_DASH, formatAmount, formatDate, formatMoment, formatSignedPercent } from '../../lib/format'
import { ProvisioningUnavailableError } from '../../lib/provisioning'
import { useUiTextFactor } from '../../lib/uiScale'
import { refName, useCurrencies } from '../entities/api'
import { useFxHistory, useFxOverview, useRefreshRates } from './api'
import { ManualRateDialog } from './ManualRateDialog'
import { PERIODS, feedState, orderCurrencies, rateDecimals, rateMove } from './model'
import type { Period } from './model'

const COLUMNS = [COL.fill, COL.amount, COL.amount, COL.date]

export function RatesTab() {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const { data, isLoading, isError } = useFxOverview()
  const { data: names } = useCurrencies()
  const refresh = useRefreshRates()
  const [selected, setSelected] = useState('USD')
  const [typing, setTyping] = useState(false)
  // The state is judged when the screen opens: a render reads no clock.
  const [now] = useState(() => Date.now())
  const rows = orderCurrencies(data?.currencies ?? [])
  const state = data ? feedState(data.checked_at, now) : null
  const nameOf = (code: string) => {
    const row = names?.find((c) => c.code === code)
    return row ? refName(row, locale) : code
  }

  if (isError) return <Callout tone="neg" title={t('rates.loadFailed')} />
  return (
    <div className="flex flex-col gap-5">
      <Card className="flex flex-col gap-4 p-5">
        <SectionTitle
          hint={t('rates.hint')}
          actions={
            <>
              <Button variant="secondary" onClick={() => setTyping(true)}>
                {t('rates.manual.open')}
              </Button>
              <Button loading={refresh.isPending} onClick={() => refresh.mutate()}>
                <RefreshCw aria-hidden className="size-4" />
                {t('rates.refresh')}
              </Button>
            </>
          }
        >
          {t('rates.title')}
        </SectionTitle>
        <p className="min-h-6 text-small text-slate-600" data-feed-state={state ?? undefined}>
          {data?.checked_at
            ? t('rates.checked', {
                moment: formatMoment(data.checked_at, locale),
                date: data.cbu_date ? formatDate(data.cbu_date, locale) : EM_DASH,
              })
            : data && t('rates.neverChecked')}
        </p>
        {state === 'silent' && <Callout tone="warn" title={t('rates.silent')} />}
        {refresh.isError && (
          <Callout
            tone="neg"
            title={t(refresh.error instanceof ProvisioningUnavailableError ? 'rates.serviceDown' : 'rates.refreshFailed')}
          />
        )}
        {refresh.data && !refresh.isPending && (
          <Callout
            tone={refresh.data.failed > 0 ? 'warn' : 'pos'}
            title={
              refresh.data.remaining + refresh.data.failed > 0
                ? t('rates.refreshedPartly', { count: refresh.data.days, left: refresh.data.remaining + refresh.data.failed })
                : t('rates.refreshed', { count: refresh.data.days })
            }
          />
        )}
      </Card>

      <RateChart ccy={selected} name={nameOf(selected)} />

      <Table id="fx-rates" columns={COLUMNS} freezeFirst>
        <thead>
          <tr>
            <th>{t('rates.columns.currency')}</th>
            <th className="num">{t('rates.columns.rate')}</th>
            <th className="num">{t('rates.columns.move')}</th>
            <th>{t('rates.columns.date')}</th>
          </tr>
        </thead>
        <tbody>
          {isLoading ? (
            <SkeletonRows columns={COLUMNS.length} />
          ) : (
            rows.map((r) => {
              const move = rateMove(r)
              const decimals = r.rate === null ? 2 : rateDecimals(r.rate)
              return (
                <tr key={r.code} className={r.code === selected ? 'bg-accent-50' : undefined}>
                  <td>
                    <button
                      type="button"
                      aria-pressed={r.code === selected}
                      onClick={() => setSelected(r.code)}
                      className="block min-h-6 w-full text-left"
                    >
                      <span className="font-semibold text-accent-700">{r.code}</span>
                      {nameOf(r.code) !== r.code && <span className="block text-caption text-slate-600">{nameOf(r.code)}</span>}
                    </button>
                  </td>
                  <td className="num font-semibold">{r.rate === null ? EM_DASH : formatAmount(r.rate, locale, decimals)}</td>
                  <td className="num">
                    {move === null ? (
                      EM_DASH
                    ) : (
                      <>
                        {move.amount > 0 ? '+' : ''}
                        {formatAmount(move.amount, locale, decimals)}
                        <span className="block text-caption text-slate-600">{formatSignedPercent(move.share, locale, 2)}</span>
                      </>
                    )}
                  </td>
                  <td>
                    {r.rate_date ? formatDate(r.rate_date, locale) : EM_DASH}
                    {r.source === 'manual' && (
                      <span className="block">
                        <Badge tone="warn">{t('rates.manual.badge')}</Badge>
                      </span>
                    )}
                  </td>
                </tr>
              )
            })
          )}
        </tbody>
      </Table>
      {typing && <ManualRateDialog currencies={rows.map((r) => r.code)} onClose={() => setTyping(false)} />}
    </div>
  )
}

function RateChart({ ccy, name }: { ccy: string; name: string }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const [period, setPeriod] = useState<Period>('365')
  const { data: points, isLoading } = useFxHistory(ccy, Number(period))
  const tick = { fontSize: `${0.6875 * useUiTextFactor()}rem`, fill: 'var(--color-slate-500)' }
  const title = name === ccy ? ccy : t('rates.chart.title', { ccy, name })
  const decimals = rateDecimals(points?.at(-1)?.rate_to_uzs ?? 1)
  return (
    <Card className="flex flex-col gap-4 p-5">
      <SectionTitle
        actions={
          <Segmented
            ariaLabel={t('rates.chart.period')}
            value={period}
            options={PERIODS.map((p) => ({ key: p, label: t(`rates.chart.periods.${p}`) }))}
            onChange={(p) => setPeriod(p as Period)}
          />
        }
      >
        {title}
      </SectionTitle>
      <div className="h-60" role="img" aria-label={title}>
        {isLoading ? (
          <Skeleton className="h-full w-full" />
        ) : (points?.length ?? 0) < 2 ? (
          <EmptyState title={t('rates.chart.empty')} hint={t('rates.chart.emptyHint')} />
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={points} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="var(--color-slate-200)" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="rate_date" tickFormatter={(d: string) => formatDate(d, locale)} minTickGap={48} tick={tick} stroke="var(--color-slate-300)" />
              <YAxis
                domain={['auto', 'auto']}
                width={72}
                tickFormatter={(v: number) => formatAmount(v, locale, v < 10 ? 2 : 0)}
                tick={tick}
                stroke="var(--color-slate-300)"
              />
              <Tooltip
                formatter={(v) => [`${formatAmount(Number(v), locale, decimals)} UZS`, `1 ${ccy}`]}
                labelFormatter={(d) => formatDate(String(d), locale)}
              />
              <Line type="linear" dataKey="rate_to_uzs" stroke="var(--color-accent-600)" strokeWidth={2} dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </Card>
  )
}
