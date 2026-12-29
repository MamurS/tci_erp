/** Signs the person out of a window nobody works in (migration 0150): a
 * warning a minute before, with one button to stay. Mounted once, above every
 * page. Only what a person does counts as work — a screen that refreshes
 * itself does not. */

import { useEffect, useRef, useState } from 'react'
import { TimerReset } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { Button, Modal } from '../components/ui'
import { tci } from '../lib/supabase'
import { useAuth } from './AuthContext'
import { IDLE_FALLBACK, IDLE_REPORT_MS, idlePhase, parseIdleLimits } from './idle'
import { lastWork, markWork } from './idleClock'
import { IDLE_KEY, useIdleLimits } from './idleLimits'

const WORK = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'] as const

export function IdleLogout() {
  const { t } = useTranslation()
  const { session, endIdle } = useAuth()
  const userId = session?.user.id ?? null
  const queryClient = useQueryClient()
  const limits = useIdleLimits()
  const minutes = (limits.data ?? IDLE_FALLBACK).minutes
  const [seconds, setSeconds] = useState<number | null>(null)
  const warning = useRef(false)
  warning.current = seconds !== null
  const report = useRef<() => void>(() => {})

  useEffect(() => {
    if (!userId) {
      setSeconds(null)
      return
    }
    let ended = false
    let reported = 0
    if (lastWork() === 0) markWork()

    const tell = () => {
      if (Date.now() - reported < IDLE_REPORT_MS) return
      reported = Date.now()
      void tci()
        .rpc('note_activity')
        .then(({ data, error }) => {
          if (!error && !ended) queryClient.setQueryData([...IDLE_KEY, userId], parseIdleLimits(data))
        })
    }
    const check = () => {
      if (ended) return
      const phase = idlePhase(lastWork(), Date.now(), minutes)
      if (phase.kind === 'ended') {
        ended = true
        setSeconds(null)
        void endIdle()
      } else setSeconds(phase.kind === 'warning' ? phase.seconds : null)
    }
    // While the warning stands only its button counts: a nudged mouse on an
    // empty desk is not a person. Time already over is not brought back.
    const work = () => {
      if (warning.current || ended) return
      const now = Date.now()
      if (now - lastWork() < 1000) return
      if (idlePhase(lastWork(), now, minutes).kind !== 'working') return check()
      markWork(now)
      tell()
    }
    report.current = () => {
      if (idlePhase(lastWork(), Date.now(), minutes).kind === 'ended') return check()
      markWork()
      setSeconds(null)
      tell()
    }

    check()
    if (!ended) tell()
    const timer = window.setInterval(check, 1000)
    const options = { capture: true, passive: true } as const
    WORK.forEach((name) => window.addEventListener(name, work, options))
    document.addEventListener('visibilitychange', check)
    return () => {
      ended = true
      window.clearInterval(timer)
      WORK.forEach((name) => window.removeEventListener(name, work, options))
      document.removeEventListener('visibilitychange', check)
    }
  }, [userId, minutes, endIdle, queryClient])

  const stay = () => report.current()
  return (
    <Modal
      open={seconds !== null && Boolean(userId)}
      size="sm"
      icon={<TimerReset />}
      title={t('idle.title')}
      description={t('idle.body')}
      onClose={stay}
      footer={
        <>
          <Button variant="secondary" onClick={() => void endIdle()}>
            {t('idle.leave')}
          </Button>
          <Button autoFocus onClick={stay}>
            {t('idle.stay')}
          </Button>
        </>
      }
    >
      <p className="text-headline font-semibold tabular-nums text-slate-800" data-idle-seconds>
        {t('idle.left', { count: seconds ?? 0 })}
      </p>
    </Modal>
  )
}
