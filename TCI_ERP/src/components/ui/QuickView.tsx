/**
 * A row's quick view (owner, 2026-12-25: the narrow column at the window's
 * edge was awkward): a WIDE, low card in the middle, its facts in columns —
 * the label above the value — with arrows to the row before and after, so a
 * list can be read one object at a time without going back to it. ← and → do
 * the same. The full page is one button away.
 */

import { ChevronLeft, ChevronRight, Eye } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { FactColumnsContext } from './factContext'
import { Modal } from './primitives'

interface QuickViewProps {
  /** The row shown, by id; null when closed. */
  shown: string | null
  /** The list in its present order: what the arrows walk through. */
  ids: readonly string[]
  /** Another row, or null to close. */
  onShow: (id: string | null) => void
  title: string
  /** One line under the title (a number, a status). */
  meta?: ReactNode
  /** The way to the full page. */
  footer?: ReactNode
  children: ReactNode
}

export function QuickView({ shown, ids, onShow, title, meta, footer, children }: QuickViewProps) {
  const { t } = useTranslation()
  const at = shown === null ? -1 : ids.indexOf(shown)
  const before = at > 0 ? (ids[at - 1] ?? null) : null
  const after = at >= 0 ? (ids[at + 1] ?? null) : null
  const step = useRef({ before, after, onShow })
  useEffect(() => {
    step.current = { before, after, onShow }
  })
  const open = shown !== null
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
      const to = event.key === 'ArrowLeft' ? step.current.before : event.key === 'ArrowRight' ? step.current.after : null
      if (to) step.current.onShow(to)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])
  const arrow =
    'inline-flex size-9 items-center justify-center rounded-md text-slate-600 hover:bg-white hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-accent-500 disabled:text-slate-400 disabled:hover:bg-transparent'
  return (
    <Modal
      open={open}
      size="form"
      title={title}
      description={meta && <span className="flex flex-wrap items-center gap-2">{meta}</span>}
      onClose={() => onShow(null)}
      status={
        ids.length > 1 && at >= 0 ? (
          <span className="flex items-center gap-1" data-quick-view-steps>
            <button type="button" className={arrow} disabled={!before} aria-label={t('ui.quickView.previous')} onClick={() => before && onShow(before)}>
              <ChevronLeft className="size-5" aria-hidden />
            </button>
            <span className="min-w-14 text-center tabular-nums">{t('ui.quickView.place', { place: at + 1, count: ids.length })}</span>
            <button type="button" className={arrow} disabled={!after} aria-label={t('ui.quickView.next')} onClick={() => after && onShow(after)}>
              <ChevronRight className="size-5" aria-hidden />
            </button>
          </span>
        ) : undefined
      }
      footer={footer}
    >
      <div data-quick-view>
        <FactColumnsContext.Provider value={true}>{children}</FactColumnsContext.Provider>
      </div>
    </Modal>
  )
}

/**
 * The «eye» that opens a row's quick view (Table v2): an icon button in the
 * row's action cell (`RowActions reveal`, sized `actionsCol([], 1)`), named
 * after the row for a screen reader. A row click still opens the full page.
 */
export function QuickViewButton({ name, onClick }: { name: string; onClick: () => void }) {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={t('ui.quickView.open', { name })}
      title={t('ui.quickView.label')}
      className="inline-flex size-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-sky-500"
    >
      <Eye className="size-4" aria-hidden />
    </button>
  )
}
