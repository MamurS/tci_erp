/** The grade a score falls in, in words. */

import type { TFunction } from 'i18next'

import { gradeForScore } from '../../../lib/ratingScale'

export function bandText(t: TFunction, score: number): string {
  const grade = gradeForScore(score)
  return t('report.placement.in', { grade, band: t(`rating.grades.${grade}.name`) })
}
