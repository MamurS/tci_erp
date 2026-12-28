/** Where a score sits on the ten-band scale, in words. */

import type { TFunction } from 'i18next'

import { SCALE_LABEL_KEYS, placeScore } from '../../../lib/ratingScale'
import type { ScalePoint } from '../../../lib/ratingScale'

export function scaleLabel(t: TFunction, point: ScalePoint): string {
  return t(`rating.scale10.${SCALE_LABEL_KEYS[point]}`)
}

export function bandText(t: TFunction, score: number): string {
  const placement = placeScore(score)
  return placement.kind === 'in'
    ? t('report.placement.in', { band: scaleLabel(t, placement.point) })
    : t('report.placement.between', {
        lower: scaleLabel(t, placement.lower),
        upper: scaleLabel(t, placement.upper),
      })
}
