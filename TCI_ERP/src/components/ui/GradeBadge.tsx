/**
 * A rating grade in the signature colour of the grade scale (Prompt 30):
 * the grade's tint with its ink — A1 teal … D3 crimson — the same on every screen,
 * in the Agenda, on cards and in tables. An unknown grade is neutral.
 */

import { useContext } from 'react'
import type { ReactNode } from 'react'

import { gradeText } from '../../lib/gradeScore'
import { BadgeSizeContext, badgeClassName } from './badgeStyles'
import type { BadgeSize } from './badgeStyles'
import { gradeBadgeTone } from './gradeTone'

export function GradeBadge({
  grade,
  number,
  size,
  title,
  children,
}: {
  grade: string | null | undefined
  /** The grade's number with its tenth, written after it («B2 · 4.6»). */
  number?: number | null
  /** By default the size of the slot it sits in, as <Badge>. */
  size?: BadgeSize
  title?: string
  /** The label, when it says more than the grade and its number. */
  children?: ReactNode
}) {
  const slot = useContext(BadgeSizeContext)
  if (!grade) return null
  const resolved = size ?? slot
  return (
    <span
      data-badge={resolved}
      data-grade={grade}
      title={title}
      className={badgeClassName(resolved, gradeBadgeTone(grade))}
    >
      {children ?? gradeText(grade, number)}
    </span>
  )
}
