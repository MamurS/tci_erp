/**
 * The portal's bell, and the critical notices nobody has answered — a limit
 * withdrawn or reduced — above EVERY page until they are: a policyholder who
 * goes straight to «Декларации» must not ship on cover that is gone.
 */

import { Link, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Bell } from 'lucide-react'

import { Callout } from '../../components/ui'
import { useClientNotices, useMarkNoticesSeen } from './api'
import { needsAnswer } from './model'
import { NoticeItem } from './NoticeItem'

export const NOTICES_PATH = '/portal/notices'
const SHOWN = 2

export function NoticeBell() {
  const { t } = useTranslation()
  const { data } = useClientNotices()
  const unread = (data ?? []).filter((n) => n.unread).length
  const label = unread > 0 ? t('portal.notices.bell', { count: unread }) : t('portal.notices.title')
  return (
    <Link
      to={NOTICES_PATH}
      aria-label={label}
      title={label}
      data-testid="notice-bell"
      className="relative flex size-11 shrink-0 items-center justify-center rounded-md text-slate-700 transition-colors hover:bg-white/70 hover:text-slate-800"
    >
      <Bell aria-hidden className="size-5" strokeWidth={2} />
      {unread > 0 && (
        <span className="absolute top-1 right-1 flex min-w-5 items-center justify-center rounded-full bg-neg-600 px-1 text-caption leading-5 font-semibold text-white tabular-nums">
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </Link>
  )
}

export function CriticalNotices() {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const { data } = useClientNotices()
  const seen = useMarkNoticesSeen()
  const waiting = (data ?? []).filter(needsAnswer)
  if (waiting.length === 0 || pathname === NOTICES_PATH) return null
  return (
    <section aria-label={t('portal.notices.critical')} role="alert" className="mb-6 space-y-3" data-critical-notices>
      {seen.isError && <Callout tone="neg" title={t('portal.notices.answerFailed')} />}
      {waiting.slice(0, SHOWN).map((notice) => (
        <div key={notice.notice_key} className="rounded-lg border border-neg-500/40 bg-neg-50 p-4 shadow-card">
          <NoticeItem
            notice={notice}
            pending={seen.isPending && seen.variables?.includes(notice.notice_key)}
            onAnswer={(key) => seen.mutate([key])}
          />
        </div>
      ))}
      {waiting.length > SHOWN && (
        <Link to={NOTICES_PATH} className="inline-flex min-h-6 items-center text-small font-semibold text-accent-700 hover:underline">
          {t('portal.notices.more', { count: waiting.length - SHOWN })}
        </Link>
      )}
    </section>
  )
}
