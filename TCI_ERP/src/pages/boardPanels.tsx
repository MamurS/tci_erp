/** The two kinds of panel a role's dashboard is built from: a short list of
 * things to work, each row leading to its object, and bars of counts. */

import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowRight, CheckCircle2, ChevronRight, CircleAlert } from 'lucide-react'

import { Badge, Card, Skeleton } from '../components/ui'
import type { BadgeTone } from '../components/ui/badgeStyles'
import { formatAmount } from '../lib/format'
import { PANEL_ROWS } from './roleBoards'

export function BoardPanel({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <Card className="min-w-0 overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <h2 className="min-w-0 text-lead font-semibold text-slate-800">{title}</h2>
        {action && <span className="shrink-0">{action}</span>}
      </div>
      {children}
    </Card>
  )
}

export function AllClear({ text }: { text: string }) {
  return (
    <div className="flex items-center gap-3 px-5 py-6 text-body text-slate-500">
      <CheckCircle2 className="size-5 shrink-0 text-pos-500" />
      {text}
    </div>
  )
}

export interface Line {
  id: string
  to?: string
  title: string
  /** What tells this row from the next: the policy, the amount, the date. */
  meta?: string | null
  badge?: { label: string; tone?: BadgeTone } | ReactNode
}

interface Query<T> {
  data: T | undefined
  isError: boolean
}

const isPlainBadge = (b: Line['badge']): b is { label: string; tone?: BadgeTone } =>
  typeof b === 'object' && b !== null && 'label' in b

/** The first rows of a queue and a link to all of it. `lines` runs only on
 * loaded data, so a panel never shows «nothing» while it is still asking. */
export function ListPanel<T>({
  title,
  to,
  query,
  lines,
  empty,
  shown = PANEL_ROWS,
}: {
  title: string
  to: string
  query: Query<T>
  lines: (data: T) => Line[]
  empty: string
  shown?: number
}) {
  const { t, i18n } = useTranslation()
  const all = query.data === undefined ? null : lines(query.data)
  return (
    <BoardPanel
      title={title}
      action={
        <Link
          to={to}
          className="inline-flex items-center gap-1 text-small font-medium text-accent-600 hover:text-accent-500"
        >
          {all && all.length > shown
            ? t('dashboard.board.all', { count: all.length, n: formatAmount(all.length, i18n.language) })
            : t('dashboard.board.open')}
          <ArrowRight className="size-3.5" />
        </Link>
      }
    >
      {all === null ? (
        <Pending failed={query.isError} />
      ) : all.length === 0 ? (
        <AllClear text={empty} />
      ) : (
        <ul className="divide-y divide-slate-100">
          {all.slice(0, shown).map((line) => (
            <li key={line.id}>
              <LineBody line={line} />
            </li>
          ))}
        </ul>
      )}
    </BoardPanel>
  )
}

function LineBody({ line }: { line: Line }) {
  const body = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body font-medium text-slate-800 phone:whitespace-normal" title={line.title}>
          {line.title}
        </span>
        {line.meta && <span className="mt-0.5 block truncate text-caption text-slate-500 phone:whitespace-normal">{line.meta}</span>}
      </span>
      {line.badge && (
        <span className="shrink-0">
          {isPlainBadge(line.badge) ? (
            <Badge size="sm" tone={line.badge.tone}>
              {line.badge.label}
            </Badge>
          ) : (
            line.badge
          )}
        </span>
      )}
    </>
  )
  const className = 'flex items-center gap-3 px-5 py-3'
  return line.to ? (
    <Link data-layout-row to={line.to} className={`group ${className} transition-colors hover:bg-accent-50/60`}>
      {body}
      <ChevronRight className="size-4 shrink-0 text-slate-400 group-hover:text-accent-500" />
    </Link>
  ) : (
    <div data-layout-row className={className}>
      {body}
    </div>
  )
}

/** Counts on one axis, in the order given: a pipeline, not a ranking. */
export function BarsPanel<T>({
  title,
  to,
  query,
  bars,
  empty,
}: {
  title: string
  to: string
  query: Query<T>
  bars: (data: T) => { key: string; label: string; count: number }[]
  empty: string
}) {
  const { t, i18n } = useTranslation()
  const rows = query.data === undefined ? null : bars(query.data)
  const max = Math.max(1, ...(rows ?? []).map((r) => r.count))
  return (
    <BoardPanel
      title={title}
      action={
        <Link
          to={to}
          className="inline-flex items-center gap-1 text-small font-medium text-accent-600 hover:text-accent-500"
        >
          {t('dashboard.board.open')}
          <ArrowRight className="size-3.5" />
        </Link>
      }
    >
      {rows === null ? (
        <Pending failed={query.isError} />
      ) : rows.every((r) => r.count === 0) ? (
        <AllClear text={empty} />
      ) : (
        <ul className="flex flex-col gap-3 px-5 py-4" aria-label={title}>
          {rows.map((row) => (
            <li
              key={row.key}
              className="grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_2rem] items-center gap-3 text-small"
            >
              <span className="text-slate-700">{row.label}</span>
              <span className="h-3 overflow-hidden rounded-full bg-slate-100">
                <span
                  className="block h-full rounded-full bg-accent-500"
                  style={{ width: `${(row.count / max) * 100}%` }}
                />
              </span>
              <span className="text-right font-semibold text-slate-800 tabular-nums">
                {formatAmount(row.count, i18n.language)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </BoardPanel>
  )
}

function Pending({ failed }: { failed: boolean }) {
  const { t } = useTranslation()
  return failed ? (
    <div className="flex items-center gap-3 px-5 py-6 text-body text-slate-600">
      <CircleAlert className="size-5 shrink-0 text-warn-500" />
      {t('common.loadFailed')}
    </div>
  ) : (
    <div className="flex flex-col gap-2 p-4">
      <Skeleton className="h-10" />
      <Skeleton className="h-10" />
      <Skeleton className="h-10" />
    </div>
  )
}
