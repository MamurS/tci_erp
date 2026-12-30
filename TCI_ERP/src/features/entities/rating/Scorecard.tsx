/**
 * The rating scorecard on screen (migration 0079): the form that builds a
 * grade from its four pillars — grade, weight, standard reason, optional
 * comment — with the weighted grade computed as it is filled in, and the
 * read-only view of a scorecard already sent (a pending proposal, the
 * history, the grade in force). The rules live in `scorecard.ts`; the
 * database checks them again.
 */

import { useTranslation } from 'react-i18next'

import { GradeBadge } from '../../../components/ui'
import { EM_DASH, formatRatio } from '../../../lib/format'
import { gradeNumber, gradePlace, gradeText } from '../../../lib/gradeScore'
import { contributions } from './scorecard'
import type { PillarInput, StoredScorecard } from './scorecard'

/** How the average comes about: «1,00 + 1,80 + 1,25 + 0,60 = 4,65 → B2 · 4.7». Each
 * part names its pillar on hover. */
export function AverageLine({
  pillars,
  value,
  grade,
  locale,
}: {
  pillars: readonly Pick<PillarInput, 'pillar' | 'grade' | 'weight'>[]
  value: number
  grade: string
  locale: string
}) {
  const { t } = useTranslation()
  return (
    <p className="text-small text-slate-600 tabular-nums" title={t('rating.scorecard.averageHint')} data-testid="average-line">
      {contributions(pillars).map((c, i) => (
        <span key={c.pillar}>
          {i > 0 && ' + '}
          <span title={`${t(`rating.scorecard.pillars.${c.pillar}.name`)}: ${gradePlace(c.grade)} (${c.grade}) × ${c.weight} %`}>
            {formatRatio(c.value, locale)}
          </span>
        </span>
      ))}
      {' = '}
      <span className="font-semibold text-slate-800">{formatRatio(value, locale)}</span>
      {' → '}
      <span className="font-semibold text-slate-800">{gradeText(grade, gradeNumber(grade, null, value))}</span>
    </p>
  )
}

/** A scorecard already sent, read-only. */
export function ScorecardView({ card, locale }: { card: StoredScorecard; locale: string }) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-2 text-small" data-testid="rating-scorecard-view">
      <table className="w-full table-fixed border-collapse">
        <colgroup>
          <col className="w-[34%]" />
          <col className="w-[4.5rem]" />
          <col className="w-[4.5rem]" />
          <col />
        </colgroup>
        <thead>
          <tr className="text-left text-caption text-slate-500">
            <th className="py-1 pr-2 font-medium">{t('rating.scorecard.pillar')}</th>
            <th className="py-1 pr-2 font-medium">{t('rating.scorecard.grade')}</th>
            <th className="py-1 pr-2 text-right font-medium">{t('rating.scorecard.weight')}</th>
            <th className="py-1 pl-2 font-medium">{t('rating.scorecard.reason')}</th>
          </tr>
        </thead>
        <tbody>
          {card.pillars.map((p) => (
            <tr key={p.pillar} className="border-t border-slate-100 align-top">
              <td className="py-2 pr-2 text-slate-700">{t(`rating.scorecard.pillars.${p.pillar}.name`)}</td>
              <td className="py-2 pr-2">
                {p.grade ? <GradeBadge grade={p.grade} /> : <span className="text-slate-500">{EM_DASH}</span>}
              </td>
              <td className="py-2 pr-2 text-right text-slate-600 tabular-nums">{p.grade ? `${p.weight} %` : EM_DASH}</td>
              <td className="py-2 pl-2 text-slate-700">
                {p.grade ? t(`rating.scorecard.reasons.${p.pillar}.${p.reason}`) : t('rating.scorecard.reasons.not_assessed')}
                {p.comment && <span className="block text-slate-500">«{p.comment}»</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-slate-200 pt-2 text-slate-600">
        <span className="flex items-center gap-2">
          {t('rating.scorecard.weighted')}
          <GradeBadge grade={card.weighted_grade} />
        </span>
        <AverageLine pillars={card.pillars} value={card.weighted_value} grade={card.weighted_grade} locale={locale} />
        <span className="flex items-center gap-2">
          {t('rating.scorecard.finalGrade')}
          <GradeBadge grade={card.grade} />
          <span className="text-slate-700">{t(`rating.scorecard.overall.${card.reason}`)}</span>
        </span>
      </div>
    </div>
  )
}
