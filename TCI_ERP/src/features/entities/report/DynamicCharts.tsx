/**
 * The two dynamics charts (revenue/receivables/payables and DIO/DPO/DSO),
 * shared by the risk report and the company dashboard, drawn in the report's
 * palette. The legend carries each line's latest figure, so nobody has to
 * read it off the axis.
 * `variant="print"` renders at a fixed size (print pagination needs stable
 * geometry), side by side; `variant="screen"` is responsive with tooltips.
 */

import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

import { EM_DASH, formatAmount, formatCompact } from '../../../lib/format'
import type { StatementBundle } from '../types'
import type { ChartRow } from './chartData'
import { buildDynamicChartData } from './chartData'
import { useUiTextFactor } from '../../../lib/uiScale'

/** Navy, process blue, orange — the brand's chart order. */
/** The series colours: the brand, the secondary brand, the orange accent —
 * tokens, so they follow the colour theme and dark mode (0082). */
export const CHART_COLORS = ['var(--color-accent-600)', 'var(--color-sky-400)', 'var(--color-brand-orange)'] as const

interface SeriesDef {
  dataKey: keyof ChartRow
  name: string
}

function ChartLegend({
  series,
  data,
  show,
}: {
  series: SeriesDef[]
  data: ChartRow[]
  show: (v: number) => string
}) {
  const last = data[data.length - 1]
  return (
    <div className="rpt-legend">
      {series.map((s, idx) => {
        const v = last?.[s.dataKey]
        return (
          <span key={s.dataKey}>
            <i style={{ background: CHART_COLORS[idx] }} />
            {s.name}
            <b>{typeof v === 'number' ? show(v) : EM_DASH}</b>
          </span>
        )
      })}
    </div>
  )
}

function DynamicsLineChart({
  data,
  series,
  variant,
  locale,
  days,
}: {
  data: ChartRow[]
  series: SeriesDef[]
  variant: 'print' | 'screen'
  locale: string
  days: boolean
}) {
  // The person's text size on screen (0081); paper keeps the A4 size.
  const textScale = useUiTextFactor()
  const axis = {
    fontSize: `${0.625 * (variant === 'screen' ? textScale : 1)}rem`,
    fill: 'var(--color-slate-500)',
    fontFamily: 'var(--font-sans)',
  }
  const tick = (v: number) => (days ? formatAmount(v, locale, 0) : formatCompact(v, locale, 0))
  const chart = (width?: number, height?: number) => (
    <LineChart
      width={width}
      height={height}
      data={data}
      margin={{ top: 6, right: 12, left: 0, bottom: 0 }}
    >
      <CartesianGrid vertical={false} stroke="var(--color-slate-200)" />
      <XAxis dataKey="period" tick={axis} tickLine={false} axisLine={{ stroke: 'var(--color-slate-300)' }} />
      <YAxis
        tick={axis}
        width={(days ? 34 : locale === 'en' ? 46 : 64) * (variant === 'screen' ? textScale : 1)}
        tickFormatter={tick}
        tickLine={false}
        axisLine={false}
      />
      {variant === 'screen' && (
        <Tooltip
          formatter={(v) => (typeof v === 'number' ? formatAmount(v, locale, 0) : v)}
          contentStyle={{ fontSize: `${0.75 * textScale}rem`, borderRadius: 8, borderColor: 'var(--color-slate-300)', background: 'var(--color-white)' }}
        />
      )}
      {series.map((s, idx) => (
        <Line
          key={s.dataKey}
          dataKey={s.dataKey}
          name={s.name}
          stroke={CHART_COLORS[idx]}
          strokeWidth={2.5}
          dot={{ r: 3.5, strokeWidth: 2, fill: 'var(--color-white)' }}
          activeDot={{ r: 4 }}
          isAnimationActive={variant === 'screen'}
          connectNulls
        />
      ))}
    </LineChart>
  )

  if (variant === 'print') return <div className="is-fixed">{chart(320, 170)}</div>
  return (
    <div className="h-56">
      <ResponsiveContainer width="100%" height="100%">
        {chart()}
      </ResponsiveContainer>
    </div>
  )
}

export function DynamicCharts({
  statements,
  variant,
  t: fixedT,
  locale: fixedLocale,
  currency,
}: {
  statements: StatementBundle[]
  variant: 'print' | 'screen'
  /** Fixed-language t for the print report; defaults to the UI language. */
  t?: TFunction
  locale?: string
  /** Shown in the amounts chart's title when given. */
  currency?: string
}) {
  const { t: uiT, i18n } = useTranslation()
  const t = fixedT ?? uiT
  const locale = fixedLocale ?? i18n.language
  const data = buildDynamicChartData(statements)

  const amounts: SeriesDef[] = [
    { dataKey: 'revenue', name: t('report.rows.revenue') },
    { dataKey: 'receivables', name: t('report.rows.accountsReceivable') },
    { dataKey: 'payables', name: t('report.rows.accountsPayable') },
  ]
  const days: SeriesDef[] = [
    { dataKey: 'dio', name: 'DIO' },
    { dataKey: 'dpo', name: 'DPO' },
    { dataKey: 'dso', name: 'DSO' },
  ]

  return (
    <div className="rpt-charts">
      <div>
        <h3>
          {currency ? t('report.charts2.revRecPay', { currency }) : t('report.charts.revRecPay')}
        </h3>
        <ChartLegend series={amounts} data={data} show={(v) => formatCompact(v, locale, 2)} />
        <DynamicsLineChart
          data={data}
          variant={variant}
          series={amounts}
          locale={locale}
          days={false}
        />
      </div>

      <div>
        <h3>
          {t('report.charts2.turnover')}
        </h3>
        <ChartLegend series={days} data={data} show={(v) => `${formatAmount(v, locale, 0)} ${t('report.tables.daysShort')}`} />
        <DynamicsLineChart data={data} variant={variant} series={days} locale={locale} days />
      </div>
    </div>
  )
}
