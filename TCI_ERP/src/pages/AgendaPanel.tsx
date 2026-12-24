/** The caller's own work, worst first — the one panel every role shares. */

import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowRight, ChevronRight } from 'lucide-react'

import { Skeleton } from '../components/ui'
import { contextFor, subjectFor, useAgendaTasks, useTaskSubjects } from '../features/agenda/api'
import {
  activeTasks,
  compareTasks,
  displayTaskType,
  formatTaskParams,
  isOverdue,
  taskLink,
  taskTitleKey,
} from '../features/agenda/catalogue'
import type { Task } from '../features/agenda/types'
import { EM_DASH, formatDue } from '../lib/format'
import { AllClear, BoardPanel } from './boardPanels'
import { PANEL_ROWS } from './roleBoards'

export function AgendaPanel() {
  const { t, i18n } = useTranslation()
  const now = new Date()
  const agenda = useAgendaTasks({ enabled: true })
  // A snoozed task is out of sight everywhere until its moment passes (0055).
  const tasks = activeTasks(agenda.data ?? [], now).sort(compareTasks)
  const shown = tasks.slice(0, PANEL_ROWS)
  const subjects = useTaskSubjects(shown)
  return (
    <BoardPanel
      title={t('dashboard.needsAttention')}
      action={
        <Link
          to="/agenda"
          className="inline-flex items-center gap-1 text-small font-medium text-accent-600 hover:text-accent-500"
        >
          {t('dashboard.allTasks', { count: tasks.length })}
          <ArrowRight className="size-3.5" />
        </Link>
      }
    >
      {agenda.isLoading ? (
        <div className="flex flex-col gap-2 p-4">
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
        </div>
      ) : tasks.length === 0 ? (
        <AllClear text={t('dashboard.noTasks')} />
      ) : (
        <ul className="divide-y divide-slate-100">
          {shown.map((task) => (
            <TaskLine
              key={task.id}
              task={task}
              subject={subjectFor(task, subjects.data)}
              context={contextFor(task, subjects.data)}
              now={now}
              locale={i18n.language}
            />
          ))}
        </ul>
      )}
    </BoardPanel>
  )
}

const PRIORITY_DOT: Record<Task['priority'], string> = {
  urgent: 'bg-neg-500',
  high: 'bg-warning-400',
  normal: 'bg-accent-300',
}

function TaskLine({
  task,
  subject,
  context,
  now,
  locale,
}: {
  task: Task
  subject: string | null
  context: string | null
  now: Date
  locale: string
}) {
  const { t } = useTranslation()
  const href = taskLink(task)
  const overdue = isOverdue(task, now)
  const body = (
    <>
      <span
        className={`mt-2 size-2 shrink-0 rounded-full ${overdue ? 'bg-neg-500' : PRIORITY_DOT[task.priority]}`}
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body font-medium text-slate-800">
          {t(taskTitleKey(task, now), {
            ...formatTaskParams(task.params, locale),
            subject: subject ?? EM_DASH,
          })}
        </span>
        <span className="mt-0.5 flex min-w-0 gap-x-2 text-caption text-slate-500">
          {/* What the task is about; the kind of task only when nothing names it. */}
          <span className="min-w-0 truncate">
            {context ?? t(`agenda.taskTypes.${displayTaskType(task, now)}`)}
          </span>
          {task.due_at && (
            <span className={`shrink-0 ${overdue ? 'font-medium text-neg-500' : ''}`}>
              ·{' '}
              {t(overdue ? 'agenda.overdueSince' : 'agenda.dueBy', {
                moment: formatDue(task.due_at, locale),
              })}
            </span>
          )}
        </span>
      </span>
      {href && (
        <ChevronRight className="mt-1 size-4 shrink-0 text-slate-400 group-hover:text-accent-500" />
      )}
    </>
  )
  return (
    <li>
      {href ? (
        <Link
          data-layout-row
          to={href}
          className="group flex items-start gap-3 px-5 py-3 transition-colors hover:bg-accent-50/60"
        >
          {body}
        </Link>
      ) : (
        <div data-layout-row className="flex items-start gap-3 px-5 py-3">
          {body}
        </div>
      )}
    </li>
  )
}
