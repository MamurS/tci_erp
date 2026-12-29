/** Mounted once, above every page: an object opened, a page sent to paper. */

import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'

import { useAuth } from '../../auth/AuthContext'
import { accessTarget, reportAccess } from '../../lib/access'

/** The database keeps one opening per quarter of an hour; so does the browser. */
const AGAIN_AFTER_MS = 15 * 60_000

export function useAccessLog(): void {
  const { pathname } = useLocation()
  const { session, actingRole } = useAuth()
  const userId = session?.user.id
  const sent = useRef(new Map<string, number>())

  useEffect(() => {
    const target = accessTarget(pathname)
    if (!userId || !actingRole || !target) return
    const key = `${userId}:${target.type}:${target.id}`
    const now = Date.now()
    if (now - (sent.current.get(key) ?? 0) < AGAIN_AFTER_MS) return
    sent.current.set(key, now)
    reportAccess('open', undefined, target)
  }, [pathname, userId, actingRole])

  useEffect(() => {
    if (!userId || !actingRole) return
    const onPrint = () => reportAccess('print')
    window.addEventListener('beforeprint', onPrint)
    return () => window.removeEventListener('beforeprint', onPrint)
  }, [userId, actingRole])
}
