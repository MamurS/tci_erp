/** The docked form's own parts: the edge that is dragged, the switch to the
 * whole window, and the question before unsaved work is left (dock.ts). */

import { Maximize2, PanelRight } from 'lucide-react'
import { useState } from 'react'
import type { KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { setDockFull, setDockWidth } from './dock'
import { rootRem } from './splitWidth'
import { useLeaveGuard } from './useLeaveGuard'

export function DockEdge({ width }: { width: number }) {
  const { t } = useTranslation()
  const [dragging, setDragging] = useState(false)
  const onKeyDown = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 4 : 1
    if (e.key === 'ArrowLeft') setDockWidth(width + step)
    else if (e.key === 'ArrowRight') setDockWidth(width - step)
    else if (e.key === 'Home') setDockWidth(null)
    else return
    e.preventDefault()
  }
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={t('ui.dock.resize')}
      aria-valuenow={Math.round(width)}
      title={t('common.split.hint')}
      tabIndex={0}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        setDragging(true)
      }}
      onPointerMove={(e) => {
        if (dragging) setDockWidth((document.documentElement.clientWidth - e.clientX) / rootRem())
      }}
      onPointerUp={() => setDragging(false)}
      onPointerCancel={() => setDragging(false)}
      onDoubleClick={() => setDockWidth(null)}
      onKeyDown={onKeyDown}
      className="group absolute inset-y-0 left-0 z-raised w-2 cursor-col-resize touch-none focus-visible:outline-none"
    >
      <span
        aria-hidden
        className={`block h-full w-1 transition-colors group-hover:bg-accent-300 group-focus-visible:bg-accent-500 ${dragging ? 'bg-accent-500' : ''}`}
      />
    </div>
  )
}

export function DockSwitch({ docked, className }: { docked: boolean; className: string }) {
  const { t } = useTranslation()
  const name = t(docked ? 'ui.dock.full' : 'ui.dock.beside')
  return (
    <button type="button" className={className} aria-label={name} title={name} onClick={() => setDockFull(docked)}>
      {docked ? <Maximize2 className="size-4" aria-hidden /> : <PanelRight className="size-4" aria-hidden />}
    </button>
  )
}

/** Another page would take the form away; another tab of this one does not. */
export function DockLeaveGuard({ dirty }: { dirty: boolean }) {
  const { t } = useTranslation()
  const { dialog } = useLeaveGuard(
    dirty,
    { title: t('ui.unsaved.title'), message: t('ui.unsaved.message'), confirmLabel: t('ui.unsaved.leave') },
    { samePageStays: true },
  )
  return dialog
}
