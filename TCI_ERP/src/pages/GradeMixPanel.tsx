import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { gradeSoft, Segmented, Skeleton } from '../components/ui'
import { useLatestGrades } from '../features/entities/api'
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
  const grades = useLatestGrades()
  const [measure, setMeasure] = useState<'count' | 'exposure'>('count')
  const exposures = useQuery({
    queryKey: ['dashboard', 'exposure-by-buyer'],
    queryFn: async () => {
      const { data, error } = await tci().from('v_buyer_exposure').select('entity_id, exposure_uzs')
      if (error) throw error
      return (data ?? []) as { entity_id: string; exposure_uzs: number | string | null }[]
    },
  })
  const mix = gradeMix(grades.data?.values() ?? [])
  const total = mix.reduce((sum, row) => sum + row.count, 0)
  const exposure = gradeExposure(grades.data ?? new Map<string, string>(), exposures.data ?? [])
  const rows = mix.map((row, i) => ({ ...row, amount: exposure.rows[i]?.amount ?? 0 }))
  const valueOf = (row: (typeof rows)[number]) => (measure === 'count' ? row.count : row.amount)
  const max = Math.max(1, ...rows.map(valueOf))
  // Exposure is offered only to whoever may read it (RLS): an error hides it.
  const exposureAvailable = !exposures.isError
  const figure = (row: (typeof rows)[number], key: 'count' | 'exposure') =>
    key === 'count' ? (
      t('dashboard.board.buyers', { count: row.count })
    ) : (
      <span title={`${formatAmount(row.amount, locale)} UZS`}>
        {row.amount > 0 ? formatCompact(row.amount, locale, 1) : '—'}
      </span>
    )
  return (
    <BoardPanel
      title={t('dashboard.gradeMix')}
      action={
        <Link
          to="/entities"
          className="text-small font-medium text-accent-600 hover:text-accent-500"
        >
          {t('dashboard.gradeMixRated', { count: total })}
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
                {/* The chosen figure leads, on the colour that measures it; the
                    other one stands at the far end. */}
                <span className="relative flex min-h-8 items-center justify-between gap-3 overflow-hidden rounded-lg bg-slate-100 px-3 py-1 text-small tabular-nums">
                  <span
                    aria-hidden
                    data-bar={row.grade}
                    className={`absolute inset-y-0 left-0 rounded-lg ${gradeSoft(row.grade)}`}
                    style={{ width: `${(valueOf(row) / max) * 100}%` }}
                  />
                  <span className="relative font-semibold whitespace-nowrap text-slate-900">{figure(row, measure)}</span>
                  {exposureAvailable && (
                    <span className="relative whitespace-nowrap text-slate-700">
                      {figure(row, measure === 'count' ? 'exposure' : 'count')}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
          {exposureAvailable && (
            <p className="text-caption text-slate-500">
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
