import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { gradeSoft, Segmented, Skeleton } from '../components/ui'
import { useLatestRatings } from '../features/entities/api'
import { formatAmount, formatCompact } from '../lib/format'
import { tci } from '../lib/supabase'
import { BoardPanel } from './boardPanels'
import { gradeExposure, gradeMix } from './dashboard'

/** The book by grade, two ways on one axis: how many rated buyers sit in each
 * grade, and how much exposure (UZS, limits in force) does — in the grade
 * colours (Prompt 30: «grade-mix and exposure charts»). */
export function GradeMixPanel() {
  const { t, i18n } = useTranslation()
  const locale = i18n.language
  const grades = useLatestRatings()
  const [measure, setMeasure] = useState<'count' | 'exposure'>('count')
  const exposures = useQuery({
    queryKey: ['dashboard', 'exposure-by-buyer'],
    queryFn: async () => {
      const { data, error } = await tci().from('v_buyer_exposure').select('entity_id, exposure_uzs')
      if (error) throw error
      return (data ?? []) as { entity_id: string; exposure_uzs: number | string | null }[]
    },
  })
  const inForce = new Map([...(grades.data ?? [])].map(([id, r]) => [id, r.grade]))
  const mix = gradeMix(inForce.values())
  const total = mix.reduce((sum, row) => sum + row.count, 0)
  const exposure = gradeExposure(inForce, exposures.data ?? [])
  const rows = mix.map((row, i) => ({ ...row, amount: exposure.rows[i]?.amount ?? 0 }))
  const valueOf = (row: (typeof rows)[number]) => (measure === 'count' ? row.count : row.amount)
  const max = Math.max(1, ...rows.map(valueOf))
  // Exposure is offered only to whoever may read it (RLS): an error hides it.
  const exposureAvailable = !exposures.isError
  const counting = measure === 'count'
  const figure = (row: (typeof rows)[number]) =>
    counting ? t('dashboard.board.buyers', { count: row.count }) : row.amount > 0 ? formatCompact(row.amount, locale, 1) : '—'
  const sum = rows.reduce((all, row) => all + row.amount, 0)
  return (
    <BoardPanel
      title={t('dashboard.gradeMix')}
      action={
        <Link
          to="/entities"
          title={counting ? undefined : `${formatAmount(sum, locale)} UZS`}
          className="text-small font-medium text-accent-600 hover:text-accent-500"
        >
          {/* The total of what is shown. */}
          {counting
            ? t('dashboard.gradeMixRated', { count: total })
            : t('dashboard.gradeMixTotal', { amount: formatCompact(sum, locale, 1) })}
        </Link>
      }
    >
      {grades.isLoading ? (
        <div className="flex flex-col gap-2 p-5">
          <Skeleton className="h-4" />
          <Skeleton className="h-4" />
          <Skeleton className="h-4" />
        </div>
      ) : total === 0 ? (
        <div className="px-5 py-6 text-body text-slate-500">{t('dashboard.gradeMixEmpty')}</div>
      ) : (
        <div className="flex flex-col gap-3 px-5 py-4">
          {exposureAvailable && (
            <div className="self-start">
              <Segmented
                ariaLabel={t('dashboard.gradeMixMeasure')}
                value={measure}
                options={[
                  { key: 'count', label: t('dashboard.gradeMixBuyers') },
                  { key: 'exposure', label: t('dashboard.gradeMixExposure') },
                ]}
                onChange={(key) => setMeasure(key as 'count' | 'exposure')}
              />
            </div>
          )}
          <ul className="flex flex-col gap-2" aria-label={t('dashboard.gradeMix')}>
            {rows.map((row) => (
              <li
                key={row.grade}
                className="grid grid-cols-[2rem_minmax(0,1fr)] items-center gap-2"
              >
                <span className="text-small font-semibold text-slate-700">{row.grade}</span>
                <span
                  title={counting ? undefined : `${formatAmount(row.amount, locale)} UZS`}
                  className="relative flex min-h-8 items-center overflow-hidden rounded-lg bg-slate-100 px-3 py-1 text-small tabular-nums"
                >
                  <span
                    aria-hidden
                    data-bar={row.grade}
                    className={`absolute inset-y-0 left-0 rounded-lg ${gradeSoft(row.grade)}`}
                    style={{ width: `${(valueOf(row) / max) * 100}%` }}
                  />
                  <span className="relative font-semibold whitespace-nowrap text-slate-900">{figure(row)}</span>
                </span>
              </li>
            ))}
          </ul>
          {exposureAvailable && (
            // Its room is kept while buyers are counted, so nothing moves.
            <p className={`text-caption text-slate-500 ${counting ? 'invisible' : ''}`}>
              {exposure.unrated > 0
                ? t('dashboard.gradeMixUnrated', {
                    amount: formatCompact(exposure.unrated, locale, 1),
                  })
                : t('dashboard.gradeMixUzs')}
            </p>
          )}
        </div>
      )}
    </BoardPanel>
  )
}
