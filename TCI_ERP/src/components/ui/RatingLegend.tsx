/**
 * The legend of the rating scale: the ten grades, their colours and names
 * (A1 the best, D3 bankrupt), each with its number, the buyer's grade marked.
 */

import { useTranslation } from 'react-i18next'

import { GRADE_CODES } from '../../lib/gradeCatalogue'
import { gradePlace } from '../../lib/gradeScore'
import { colorForGrade } from '../../lib/ratingScale'

export function RatingLegend({ grade, className = '' }: { grade?: string | null; className?: string }) {
  const { t } = useTranslation()
  return (
    <div className={className}>
      <div className="mb-1 font-display text-caption font-bold text-accent-600">{t('rating.legendTitle')}</div>
      <ol className="grid grid-cols-5 gap-x-px gap-y-2 sm:grid-cols-10">
        {GRADE_CODES.map((code) => (
          <li key={code} className="flex min-w-0 flex-col gap-0.5" aria-current={grade === code || undefined}>
            <span
              className={`py-0.5 text-center font-display text-caption font-bold text-slate-900 ${
                grade === code ? 'outline-2 outline-offset-1 outline-slate-900' : ''
              }`}
              style={{ backgroundColor: colorForGrade(code) }}
            >
              {code} · {gradePlace(code)}
            </span>
            <span className="text-center font-display text-caption leading-tight [overflow-wrap:anywhere] text-slate-500 hyphens-auto">
              {t(`rating.grades.${code}.name`)}
            </span>
          </li>
        ))}
      </ol>
    </div>
  )
}
