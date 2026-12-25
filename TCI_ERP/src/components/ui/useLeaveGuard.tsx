/** Unsaved work is asked about before it is left: closing the tab, and every
 * link inside the app (the browser router has no blocker of its own). */

import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'

import { ConfirmDialog } from './ConfirmDialog'

interface LeaveTexts {
  title: string
  message: string
  confirmLabel: string
}

export function useLeaveGuard(
  dirty: boolean,
  texts: LeaveTexts,
  onLeave?: () => void,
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
      const anchor = (e.target as HTMLElement | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!anchor || anchor.target === '_blank' || anchor.origin !== window.location.origin) return
      if (anchor.closest('[role="dialog"]')) return
      e.preventDefault()
      e.stopPropagation()
      setLeaveTo(anchor.pathname + anchor.search)
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    document.addEventListener('click', onClick, true)
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload)
      document.removeEventListener('click', onClick, true)
    }
  }, [dirty])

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
