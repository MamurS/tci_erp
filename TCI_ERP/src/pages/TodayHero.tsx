/**
 * The first thing a person sees: who they are today, the one thing to do
 * next, their desk's figures — over the live map of the trade the book
 * insures. The map is there for everyone who may see the limits; an empty
 * book simply shows the world.
 */

import { useContext, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ArrowRight, CheckCircle2 } from 'lucide-react'

import { useAuth } from '../auth/AuthContext'
import { TradeMap } from '../components/map/TradeMap'
import { byCountry, placeLabels } from '../components/map/flows'
import type { CountryExposure, TradeLimit, View } from '../components/map/flows'
import { LinkButton } from '../components/ui'
import { PageHelpContext } from '../components/ui/pageHelp'
import { contextFor, subjectFor, useAgendaTasks, useTaskSubjects } from '../features/agenda/api'
import {
  activeTasks,
  compareTasks,
  formatTaskParams,
  isOverdue,
  taskLink,
  taskTitleKey,
} from '../features/agenda/catalogue'
import { DemoModeChip } from '../features/demo'
import { useCreditPortfolio } from '../features/portfolio/api'
import { num } from '../features/portfolio/aggregate'
import { useCountryName } from '../features/portfolio/useCountryName'
import { EM_DASH, formatCompact, formatDue, formatLongDate } from '../lib/format'
import { isStaff } from '../lib/roles'
import { tci } from '../lib/supabase'
import { dayPart } from './dashboard'
import { RoleKpis } from './RoleKpis'

export function TodayHero() {
  const { t, i18n } = useTranslation()
  const { roles } = useAuth()
  const Help = useContext(PageHelpContext)
  const now = new Date()
  const limits = useTrade()
  const countries = useMemo(() => byCountry(limits), [limits])
  const [active, setActive] = useState<string | null>(null)
  return (
    <section
      data-hero
      className="relative -mt-2 overflow-hidden rounded-xl text-slate-800 lg:-mt-3"
    >
      <span aria-hidden className="hero-light pointer-events-none absolute inset-0" />
      <div className="relative flex flex-col gap-4 px-5 py-4 sm:px-6">
        <div className="grid grid-cols-[minmax(0,1fr)] items-center gap-x-6 gap-y-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] 2xl:grid-cols-2">
          <div className="relative z-[1] min-w-0">
            <p className="text-small text-slate-700">
              {formatLongDate(now, i18n.language)}
              {' · '}
              {roles.length ? roles.map((r) => t(`roles.${r}`)).join(' · ') : t('roles.unassigned')}
            </p>
            <h1 className="flex flex-wrap items-center gap-x-3 gap-y-1 font-display text-headline leading-tight font-semibold text-slate-800">
              {t(`dashboard.greeting.${dayPart(now)}`)}
              {Help && (
                <span className="phone:hidden">
                  <Help inverse />
                </span>
              )}
              {isStaff(roles) && <DemoModeChip />}
            </h1>
            <NextTask now={now} />
          </div>
          <figure
            className="hidden min-w-0 lg:block"
            aria-label={t('dashboard.map.title')}
            title={t('dashboard.map.note')}
          >
            <TradeMap limits={limits} countries={countries} active={active} onActive={setActive}>
              {(view) => (
                <CountryLabels
                  view={view}
                  countries={countries}
                  active={active}
                  onActive={setActive}
                />
              )}
            </TradeMap>
            <figcaption className="sr-only">{t('dashboard.map.note')}</figcaption>
          </figure>
        </div>
        {/* Label, figure and note each on one line across the tiles. */}
        <div className="relative grid grid-cols-[repeat(auto-fit,minmax(min(100%,calc(8.5rem*var(--ui-text,1))),1fr))] gap-3 phone:grid-cols-2 [&>[data-kpi]]:row-span-3 [&>[data-kpi]]:grid [&>[data-kpi]]:grid-rows-subgrid [&>[data-kpi]]:gap-y-1 [&>[data-kpi]]:py-2.5 [&_[data-kpi-icon]]:hidden">
          <RoleKpis role={roles[0]} />
        </div>
      </div>
    </section>
  )
}

/** The limits in force as trade between two countries. */
function useTrade(): TradeLimit[] {
  const portfolio = useCreditPortfolio()
  const ids = useMemo(
    () => [...new Set((portfolio.data ?? []).map((r) => r.policyholder_entity_id))].sort(),
    [portfolio.data],
  )
  const sellers = useQuery({
    queryKey: ['portfolio', 'seller-countries', ids],
    enabled: ids.length > 0,
    queryFn: async () => {
      const { data, error } = await tci()
        .from('legal_entities')
        .select('id, country_code')
        .in('id', ids)
      if (error) throw error
      return new Map((data ?? []).map((e) => [e.id as string, e.country_code as string | null]))
    },
  })
  return useMemo(
    () =>
      (portfolio.data ?? []).map((r) => ({
        from: sellers.data?.get(r.policyholder_entity_id) ?? null,
        to: r.buyer_country,
        amount: num(r.amount_uzs),
        grade: r.current_grade,
      })),
    [portfolio.data, sellers.data],
  )
}

/** The worst-first top of the person's own Agenda, ready to open. */
function NextTask({ now }: { now: Date }) {
  const { t, i18n } = useTranslation()
  const agenda = useAgendaTasks({ enabled: true })
  const tasks = activeTasks(agenda.data ?? [], now).sort(compareTasks)
  const task = tasks[0]
  const subjects = useTaskSubjects(task ? [task] : [])
  if (!agenda.data)
    return (
      <div
        className="mt-3 h-20 max-w-2xl animate-pulse rounded-lg bg-white/55"
        aria-hidden="true"
      />
    )
  if (!task) {
    return (
      <p className="mt-3 flex items-center gap-2 text-lead text-slate-700">
        <CheckCircle2 className="size-5 text-success-600" />
        {t('dashboard.next.clear')}
      </p>
    )
  }
  const late = isOverdue(task, now)
  const subject = subjectFor(task, subjects.data)
  return (
    <div className="mt-3 flex max-w-3xl flex-wrap items-center gap-x-5 xl:flex-nowrap gap-y-3 rounded-lg bg-white/60 px-4 py-3 ring-1 ring-slate-200 backdrop-blur-md">
      <div className="min-w-0 flex-[1_1_16rem]">
        <p className="flex flex-wrap items-center gap-x-2 text-caption font-medium text-slate-700">
          <span
            aria-hidden
            className={`size-2 shrink-0 rounded-full ${late ? 'bg-danger-400' : 'bg-accent-400'}`}
          />
          {t('dashboard.next.title')}
          {task.due_at && (
            <span className={late ? 'text-danger-700' : ''}>
              ·{' '}
              {t(late ? 'agenda.overdueSince' : 'agenda.dueBy', {
                moment: formatDue(task.due_at, i18n.language),
              })}
            </span>
          )}
        </p>
        <p className="mt-0.5 text-body font-semibold text-slate-800">
          {t(taskTitleKey(task, now), {
            ...formatTaskParams(task.params, i18n.language),
            subject: subject ?? EM_DASH,
          })}
        </p>
        {contextFor(task, subjects.data) && (
          <p className="mt-0.5 truncate text-small text-slate-700">
            {contextFor(task, subjects.data)}
          </p>
        )}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 xl:flex-col">
        <LinkButton to={taskLink(task) ?? '/agenda'} variant="onBand">
          {t('dashboard.next.start')}
          <ArrowRight className="size-4" />
        </LinkButton>
        {tasks.length > 1 && (
          <Link
            to="/agenda"
            className="text-small font-medium text-slate-700 underline-offset-4 hover:text-slate-800 hover:underline"
          >
            {t('dashboard.next.more', { count: tasks.length - 1 })}
          </Link>
        )}
      </div>
    </div>
  )
}

const SIDE = {
  right: 'ml-3 -translate-y-1/2',
  left: '-translate-x-[calc(100%+0.75rem)] -translate-y-1/2 items-end',
  above: '-translate-x-1/2 -translate-y-[calc(100%+0.75rem)] items-center',
  below: 'mt-3 -translate-x-1/2 items-center',
} as const

/** The largest countries by name, each opening its limits. */
function CountryLabels({
  view,
  countries,
  active,
  onActive,
}: {
  view: View
  countries: readonly CountryExposure[]
  active: string | null
  onActive: (country: string | null) => void
}) {
  const { t, i18n } = useTranslation()
  const name = useCountryName()
  const labels = placeLabels(
    countries.map((c) => c.country),
    view,
    30,
    22,
    6,
  )
  return labels.map((label) => {
    const c = countries.find((x) => x.country === label.country) as CountryExposure
    return (
      <Link
        key={label.country}
        to={`/limits?view=inforce&q=${encodeURIComponent(name(c.country))}`}
        style={{ left: `${label.left}%`, top: `${label.top}%` }}
        title={
          c.missingRates ? t('dashboard.map.missingRates', { count: c.missingRates }) : undefined
        }
        onMouseEnter={() => onActive(c.country)}
        onMouseLeave={() => onActive(null)}
        onFocus={() => onActive(c.country)}
        onBlur={() => onActive(null)}
        className={`absolute flex max-w-[34%] flex-col rounded-md px-2 py-0.5 leading-tight whitespace-nowrap transition-[background-color,opacity] focus-visible:outline-2 focus-visible:outline-accent-500 ${
          SIDE[label.side]
        } ${active === c.country ? 'bg-white/85' : active ? 'opacity-40' : ''}`}
      >
        <span className="w-full truncate text-caption font-medium text-slate-800 [text-shadow:0_0_6px_var(--color-white),0_0_2px_var(--color-white)]">
          {name(c.country)}
        </span>
        <span className="flex items-center gap-2 text-caption text-slate-700 tabular-nums [text-shadow:0_0_6px_var(--color-white),0_0_2px_var(--color-white)]">
          {formatCompact(c.amount, i18n.language, 1)}
          {c.missingRates > 0 && '+'}
          {c.worst && <b className="font-semibold text-slate-800">{c.worst}</b>}
        </span>
      </Link>
    )
  })
}
