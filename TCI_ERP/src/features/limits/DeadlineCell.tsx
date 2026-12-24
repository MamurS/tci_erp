/** «Решить до»: the day underwriting owes the decision by (0105), and — only
 * when it matters — that it is today or how late it is. */

import { useTranslation } from 'react-i18next'

import { todayIso } from '../../components/ui/dateEntry'
import { EM_DASH, formatDate } from '../../lib/format'
import { deadlineOn } from './deadline'

export function DeadlineCell({ due, decidedOn }: { due?: string | null; decidedOn?: string | null }) {
  const { t, i18n } = useTranslation()
  const on = deadlineOn(due, decidedOn ? todayIso(new Date(decidedOn)) : todayIso())
  if (!on) return <span className="text-slate-500">{EM_DASH}</span>
  const late = on.state === 'overdue'
  return (
    <>
      <span className={`block whitespace-nowrap ${late ? 'font-semibold text-neg-600' : ''}`}>
        {formatDate(due, i18n.language)}
      </span>
      {late && (
        <span className="block text-caption text-neg-600">{t('limits.deadline.late', { count: on.days })}</span>
      )}
      {on.state === 'today' && !decidedOn && (
        <span className="block text-caption font-semibold text-slate-800">{t('limits.deadline.today')}</span>
      )}
    </>
  )
}
