/** When the policyholder hears back about a limit request (0105): the day, or
 * why there is none yet. A day that has passed is said plainly. */

import { useTranslation } from 'react-i18next'

import { todayIso } from '../../components/ui/dateEntry'
import { formatDate } from '../../lib/format'
import { deadlineOn } from '../limits/deadline'

export function AnswerBy({ status, answerBy }: { status: string; answerBy?: string | null }) {
  const { t, i18n } = useTranslation()
  const on = deadlineOn(answerBy, todayIso())
  const text =
    on?.state === 'overdue'
      ? t('portal.limits.answer.late')
      : on
        ? t('portal.limits.answer.by', { date: formatDate(answerBy, i18n.language) })
        : status === 'information_gathering'
          ? t('portal.limits.answer.gathering')
          : status === 'pending_entity'
            ? t('portal.limits.answer.identifying')
            : null
  return text ? <span className="block text-caption whitespace-normal text-slate-600">{text}</span> : null
}
