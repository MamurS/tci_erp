/**
 * A key figure with context (Prompt 30, phase 2): the number is the hero
 * (display face), its unit smaller beside it, the label small above; under
 * it the change against a STATED baseline (▲ 4.2 % vs last month — arrow AND
 * words, never colour alone) and a sparkline of the recent values. A card is
 * a link when it leads somewhere.
 */

import { useContext } from 'react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { formatPercent } from '../../lib/format'
import { BandFiguresContext } from './bandFigures'
import { kpiDelta, sparklinePath } from './kpi'
import type { GoodDirection } from './kpi'

const DELTA_TONES = {
  pos: 'text-success-600',
  neg: 'text-danger-600',
  neutral: 'text-slate-600',
} as const
// On the navy hero band: light steps of the same hues.
const DELTA_TONES_INVERSE = {
  pos: 'text-success-600',
  neg: 'text-danger-600',
  neutral: 'text-slate-600',
} as const

export interface KpiCardProps {
  label: ReactNode
  value: ReactNode
  /** Smaller and lighter beside the value («UZS», «policies»). */
  unit?: ReactNode
  /** The full figure on hover, when `value` is human-scale. */
  title?: string
  /** For the change: the current and the baseline as numbers. */
  current?: number | null
  baseline?: number | null
  /** What the baseline is («vs last month»). */
  baselineLabel?: ReactNode
  good?: GoodDirection
  /** Recent values, oldest first. */
  trend?: readonly (number | null)[]
  /** One quiet line when there is no change to show. */
  meta?: ReactNode
  to?: string
  icon?: ReactNode
  /** Anything the figure needs under it (a progress bar, a breakdown). */
  children?: ReactNode
  /** `inverse`: a tile on the navy hero band (HeroBand). */
  tone?: 'default' | 'inverse'
  /** A colour bar along the top (a `bg-…` class): a grade's own colour. */
  ribbon?: string
}

export function KpiCard({
  label,
  value,
  unit,
  title,
  current = null,
  baseline = null,
  baselineLabel,
  good = 'none',
  trend,
  meta,
  to,
  icon,
  children,
  tone = 'default',
  ribbon,
}: KpiCardProps) {
  const inv = tone === 'inverse'
  const { i18n } = useTranslation()
  const figures = useContext(BandFiguresContext)
  const line = inv && (figures === 'line' || figures === 'detail')
  const delta = kpiDelta(current, baseline, good)
  const path = trend ? sparklinePath(trend) : null
  if (line) {
    // One figure of a working screen's band: label over value, the rest on hover.
    const hint =
      [title, typeof meta === 'string' ? meta : null].filter(Boolean).join('\n') || undefined
    const figure = (
      <>
        <span className="text-caption font-medium whitespace-nowrap text-slate-600">{label}</span>
        <span className="flex items-baseline gap-2 font-display text-title leading-none font-semibold whitespace-nowrap text-slate-800 tabular-nums">
          {value}
          {unit && (
            <span className="font-sans text-caption font-medium text-slate-600">{unit}</span>
          )}
          {ribbon && <span aria-hidden className={`size-2.5 self-center rounded-full ${ribbon}`} />}
        </span>
        {figures === 'detail' && meta && (
          <span className="text-caption whitespace-nowrap text-slate-600">{meta}</span>
        )}
      </>
    )
    const cls = 'flex min-h-6 min-w-0 flex-col gap-1 rounded-md text-left'
    return to ? (
      <Link
        to={to}
        data-kpi
        title={hint}
        className={`${cls} underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent-500`}
      >
        {figure}
      </Link>
    ) : (
      <div data-kpi title={hint} className={cls}>
        {figure}
      </div>
    )
  }
  const body = (
    <>
      {ribbon && <span aria-hidden className={`absolute inset-x-0 top-0 h-1 ${ribbon}`} />}
      <span
        className={`flex items-start justify-between gap-2 text-caption font-medium ${inv ? 'text-slate-600' : 'text-slate-600'}`}
      >
        <span className="min-w-0">{label}</span>
        {icon && (
          <span data-kpi-icon className={`${inv ? 'text-accent-700' : 'text-slate-600'} [&_svg]:size-4`}>
            {icon}
          </span>
        )}
      </span>
      <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1" title={title}>
        <span
          // A long figure breaks at its space («≈ 203.2» / «млн») rather
          // than be cut when the text size grows.
          className={`font-display leading-none font-semibold tabular-nums ${inv ? 'text-headline text-slate-800 phone:text-title' : 'text-headline text-slate-800'}`}
        >
          {value}
        </span>
        {unit && (
          <span
            className={`text-small font-medium whitespace-nowrap ${inv ? 'text-slate-600' : 'text-slate-600'}`}
          >
            {unit}
          </span>
        )}
      </span>
      <span className="flex min-w-0 flex-col gap-2">
        {delta && meta && (
          <span className={`text-caption ${inv ? 'text-slate-600' : 'text-slate-600'}`}>
            {meta}
          </span>
        )}
        <span className={path ? 'flex min-h-6 items-end justify-between gap-3' : 'flex items-end'}>
          <span className={`min-w-0 text-caption ${inv ? 'text-slate-600' : 'text-slate-600'}`}>
            {delta ? (
              <>
                <span
                  className={`font-semibold tabular-nums ${(inv ? DELTA_TONES_INVERSE : DELTA_TONES)[delta.tone]}`}
                >
                  {delta.direction === 'up' ? '▲' : delta.direction === 'down' ? '▼' : '•'}{' '}
                  {formatPercent(Math.abs(delta.ratio), i18n.language, 1)}
                </span>
                {baselineLabel && <> {baselineLabel}</>}
              </>
            ) : (
              meta
            )}
          </span>
          {path && (
            <svg viewBox="0 0 80 24" className="h-6 w-20 shrink-0" aria-hidden="true">
              <path
                d={path}
                fill="none"
                stroke={inv ? 'var(--color-accent-400)' : 'var(--color-data-1)'}
                strokeWidth={inv ? 2 : 1.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          )}
        </span>
        {children}
      </span>
    </>
  )
  const className = inv
    ? 'relative flex min-w-0 flex-col gap-2 overflow-hidden rounded-lg bg-white/55 px-4 py-4 text-left ring-1 ring-slate-200 backdrop-blur-sm'
    : 'relative flex min-w-0 flex-col gap-2 overflow-hidden rounded-lg border border-slate-200 bg-white px-4 py-4 text-left shadow-card'
  return to ? (
    <Link
      to={to}
      data-kpi
      className={`${className} transition-colors focus-visible:outline-2 ${
        inv
          ? 'hover:bg-white/70 focus-visible:outline-accent-500'
          : 'hover:border-slate-300 focus-visible:outline-sky-500'
      }`}
    >
      {body}
    </Link>
  ) : (
    <div data-kpi className={className}>
      {body}
    </div>
  )
}
