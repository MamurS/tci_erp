/**
 * Working through a queue without going back to the list: where this item
 * stands, the one before, the one after. Once the item is done it is no
 * longer in the queue, and the bar offers the next one instead.
 */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react'

import { LinkButton } from './LinkButton'
import { stepperState } from './workStepper'

export interface WorkItem {
  id: string
  to: string
  name: string
}

export function WorkStepper({
  items,
  current,
  label,
}: {
  items: readonly WorkItem[] | undefined
  current: string
  label: string
}) {
  const { t } = useTranslation()
  // Where the item stood when it was opened: the next one after it is done.
  const [was, setWas] = useState<{ id: string; index: number } | null>(null)
  if (!items) return null
  const at = items.findIndex((i) => i.id === current)
  if (at >= 0 && (was?.id !== current || was.index !== at)) setWas({ id: current, index: at })
  const { index, prev, next } = stepperState(items, current, was?.id === current ? was.index : null)
  if (!prev && !next) return null
  return (
    <nav
      aria-label={label}
      data-work-stepper
      className="-mt-2 mb-5 flex min-h-9 flex-wrap items-center gap-x-3 gap-y-2 text-small text-slate-500"
    >
      <span className="font-medium text-slate-700">{label}</span>
      {index !== null && (
        <span className="tabular-nums">
          {t('ui.stepper.position', { index: index + 1, total: items.length })}
        </span>
      )}
      <span className="flex-1" />
      {prev && (
        <LinkButton to={prev.to} variant="ghost" size="sm" title={prev.name}>
          <ChevronLeft className="size-4" />
          {t('ui.stepper.previous')}
        </LinkButton>
      )}
      {next && (
        <LinkButton
          to={next.to}
          variant={index === null ? 'primary' : 'secondary'}
          size="sm"
          title={next.name}
        >
          <span className="max-w-64 truncate">{t('ui.stepper.next', { name: next.name })}</span>
          {index === null ? <ArrowRight className="size-4" /> : <ChevronRight className="size-4" />}
        </LinkButton>
      )}
    </nav>
  )
}
