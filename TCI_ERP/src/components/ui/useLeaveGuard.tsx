/** Unsaved work is asked about before it is left: closing the tab, and every
 * link inside the app (the browser router has no blocker of its own). */

import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'

import { ConfirmDialog } from './ConfirmDialog'
import { ROW_OWN_CLICK } from './linkRow'

interface LeaveTexts {
  title: string
  message: string
  confirmLabel: string
}

export function useLeaveGuard(
  dirty: boolean,
  texts: LeaveTexts,
  { onLeave, samePageStays = false }: {
    onLeave?: () => void
    /** A link to another view of this very page keeps the work: do not ask. */
    samePageStays?: boolean
  } = {},
): { leave: (to: string) => void; dialog: ReactNode } {
  const navigate = useNavigate()
  const [leaveTo, setLeaveTo] = useState<string | null>(null)

  useEffect(() => {
    if (!dirty) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const target = e.target as HTMLElement | null
      if (target?.closest?.('[role="dialog"]')) return
      const anchor = target?.closest?.('a[href]') as HTMLAnchorElement | null
      let to: string | null = null
      if (anchor) {
        if (anchor.target === '_blank' || anchor.origin !== window.location.origin) return
        to = anchor.pathname + anchor.search
      } else {
        // A list row opens its object by itself (LinkRow).
        const row = target?.closest?.<HTMLElement>('[data-link-row]')
        const own = target?.closest?.(ROW_OWN_CLICK)
        if (row && !(own && row.contains(own))) to = row.dataset.linkRow ?? null
      }
      if (!to || (samePageStays && to.split('?')[0] === window.location.pathname)) return
      e.preventDefault()
      e.stopPropagation()
      setLeaveTo(to)
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    document.addEventListener('click', onClick, true)
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload)
      document.removeEventListener('click', onClick, true)
    }
  }, [dirty, samePageStays])

  return {
    leave: (to) => (dirty ? setLeaveTo(to) : void navigate(to)),
    dialog: (
      <ConfirmDialog
        open={leaveTo !== null}
        tone="danger"
        {...texts}
        onConfirm={() => {
          const to = leaveTo
          setLeaveTo(null)
          onLeave?.()
          if (to) void navigate(to)
        }}
        onCancel={() => setLeaveTo(null)}
      />
    ),
  }
}
