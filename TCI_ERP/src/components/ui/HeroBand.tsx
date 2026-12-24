/**
 * The hero band of a signature screen (v3, 2026-12-24): the one saturated
 * surface of a page — near-black ink lit by the brand's cobalt and one warm
 * glow, no pictures — with the title, the actions and the page's key figures on it.
 * Everything else on the page is quiet, so the eye starts here.
 *
 * Children render on the band: use `KpiCard tone="inverse"` for figures and
 * light text tokens (`text-white`, `text-accent-100`) for anything else.
 */

import { useContext } from 'react'
import type { ReactNode } from 'react'

import { OnBandContext } from './bandContext'
import { PageHelpContext } from './pageHelp'
import { BandFiguresContext } from './bandFigures'

interface HeroBandProps {
  /** The figures (`children`) in one line beside the title instead of tiles:
   * a working screen, whose list must start high; `detail` keeps the small
   * line under each figure (a deadline, the terms). */
  line?: boolean | 'detail'
  eyebrow?: ReactNode
  title: ReactNode
  subtitle?: ReactNode
  /** Badges beside the title (a grade, a status). */
  status?: ReactNode
  actions?: ReactNode
  /** The key figures, laid out by the band in an even row. */
  children?: ReactNode
  /** Drawn without the lights (a print-like or very small band). */
  plain?: boolean
  /** Which page frame it sits in: the staff app's (py-6 / lg:py-7) or the
   * portal's (py-7). It is exactly as wide as the content under it (owner,
   * 2026-10-27: header and tables one width). */
  bleed?: 'app' | 'portal'
  /** A registry's or a queue's header: the same band, shorter, a smaller
   * title, no figure tiles. */
  compact?: boolean
  /** Figures in one line under the title — for a compact band on a screen
   * that needs its height (the Agenda's Triage fills the viewport). */
  stats?: readonly HeroStat[]
}

export interface HeroStat {
  key: string
  label: ReactNode
  value: ReactNode
  /** A dot before the figure: what it means (red overdue, amber today …). */
  dot?: 'danger' | 'warning' | 'success'
}

const DOT = {
  danger: 'bg-danger-400',
  warning: 'bg-warning-300',
  success: 'bg-success-400',
} as const

const BLEED = {
  app: '-mt-2 rounded-xl px-5 sm:px-7 lg:-mt-3',
  portal: '-mt-3 rounded-xl px-5 sm:px-7',
} as const

export function HeroBand({
  eyebrow,
  title,
  subtitle,
  status,
  actions,
  children,
  plain = false,
  bleed = 'app',
  compact = false,
  stats,
  line = false,
}: HeroBandProps) {
  const Help = useContext(PageHelpContext)
  return (
    <section
      data-hero
      data-brand-surface
      className={`relative mb-6 overflow-hidden bg-frame text-white shadow-card ${compact ? 'pt-6 pb-5' : 'pt-7 pb-6'} ${BLEED[bleed]}`}
    >
      {!plain && (
        <span aria-hidden className="hero-light pointer-events-none absolute inset-0" />
      )}
      <div className="relative flex flex-col gap-6">
        <div className={`flex flex-wrap items-end justify-between gap-4 ${line === 'detail' ? 'lg:flex-nowrap' : ''}`}>
          {/* The figures of a compact band sit on the title's row, so the
              band stays one line tall (the Agenda's Triage needs the height). */}
          <div className="flex min-w-0 flex-wrap items-end gap-x-10 gap-y-4">
            <div className="min-w-0">
              {eyebrow && (
                <div className="mb-2 text-caption font-semibold text-sky-200">
                  {eyebrow}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-3">
                <h1
                  className={`min-w-0 font-display leading-tight font-semibold text-white ${compact ? 'text-headline' : 'text-display'}`}
                >
                  {title}
                </h1>
                {Help && <span className="phone:hidden"><Help inverse /></span>}
                {status}
              </div>
              {subtitle && <div className="mt-2 text-body text-accent-100">{subtitle}</div>}
            </div>
            {line && children && (
              <BandFiguresContext.Provider value={line === 'detail' ? 'detail' : 'line'}>
                <div className="flex min-w-0 flex-wrap items-end gap-x-8 gap-y-3">{children}</div>
              </BandFiguresContext.Provider>
            )}
            {stats && stats.length > 0 && (
              <dl className="flex flex-wrap items-end gap-x-8 gap-y-3">
                {stats.map((stat) => (
                  <div key={stat.key} className="flex flex-col gap-1">
                    <dt className="text-caption font-medium text-accent-100">{stat.label}</dt>
                    <dd className="flex items-center gap-2 font-display text-headline leading-none font-semibold text-white tabular-nums">
                      {stat.dot && (
                        <span aria-hidden className={`size-2 rounded-full ${DOT[stat.dot]}`} />
                      )}
                      {stat.value}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
          {actions && (
            <OnBandContext.Provider value={true}>
              <div className="flex flex-wrap items-center gap-2">
                {actions}
              </div>
            </OnBandContext.Provider>
          )}
        </div>
        {!line && children && (
          // As many tiles to a row as fit at their least width, which grows
          // with the person's text size (uiScale.ts): a figure never cut.
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,calc(10rem*var(--ui-text,1))),1fr))] gap-4 phone:grid-cols-2 phone:gap-3">
            {children}
          </div>
        )}
      </div>
    </section>
  )
}
