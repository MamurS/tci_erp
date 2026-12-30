/** A company's grade with its number, where the row at hand carries the grade
 * alone. The number is left out when it belongs to another grade. */
import { GradeBadge } from '../../../components/ui'
import type { BadgeSize } from '../../../components/ui/badgeStyles'
import { useLatestRatings } from '../api'

export function BuyerGrade({
  entityId,
  grade,
  size,
  title,
}: {
  entityId: string
  /** By default the grade in force. */
  grade?: string | null
  size?: BadgeSize
  title?: string
}) {
  const latest = useLatestRatings().data?.get(entityId)
  const shown = grade === undefined ? latest?.grade : grade
  return <GradeBadge grade={shown} number={latest?.grade === shown ? latest?.number : null} size={size} title={title} />
}
