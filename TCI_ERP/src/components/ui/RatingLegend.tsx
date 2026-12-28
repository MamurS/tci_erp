/**
 * The ten-band legend of the rating scale (src/lib/ratingScale.ts holds the
 * bands and colours). Lower score = better.
 */

import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'

import {
  SCALE_LABEL_KEYS,
  SCALE_POINTS,
  colorForPoint,
  placeScore,
} from '../../lib/ratingScale'
import type { ScalePoint } from '../../lib/ratingScale'

interface RatingLegendProps {
  t?: TFunction
  /** Highlight the cell the score falls in. */
  score?: number | null
  className?: string
}

/** «LEGEND: CREDIT RATING SCALE» — ten coloured cells and their names. */
export function RatingLegend({ t: tProp, score, className = '' }: RatingLegendProps) {
  const { t: tHook } = useTranslation()
  const t = tProp ?? tHook
  // The same placement the report's text uses: "in" one band, or between two.
  const placement = score === null || score === undefined ? null : placeScore(score)
  const isActive = (point: ScalePoint) =>
    placement !== null &&
    (placement.kind === 'in'
      ? placement.point === point
      : placement.lower === point || placement.upper === point)
  return (
    <div className={className}>
      <div className="mb-1 font-display text-caption font-bold text-accent-600">
        {t('rating.legendTitle')}
      </div>
      <div className="grid grid-cols-10 gap-px">
        {SCALE_POINTS.map((point) => (
          <div
            key={point}
            className={`py-0.5 text-center font-display text-caption font-bold text-white ${
              isActive(point) ? 'ring-2 ring-accent-600 ring-inset' : ''
            }`}
            style={{ backgroundColor: colorForPoint(point) }}
          >
            {point}
          </div>
        ))}
      </div>
      <div className="mt-0.5 grid grid-cols-10 gap-px">
        {SCALE_POINTS.map((point) => (
          <div
            key={point}
            className="text-center font-display text-caption leading-tight [overflow-wrap:anywhere] text-slate-500 hyphens-auto"
          >
            {t(`rating.scale10.${SCALE_LABEL_KEYS[point]}`)}
          </div>
        ))}
      </div>
    </div>
  )
}
