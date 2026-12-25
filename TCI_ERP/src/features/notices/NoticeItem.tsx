/** One notice: what happened, what it means for the policyholder, and — for a
 * critical one nobody has answered — the button that records it was read. */

import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, Bell, OctagonAlert } from 'lucide-react'

import { Button } from '../../components/ui'
import { formatMoment } from '../../lib/format'
import { hasDetail, needsAnswer, noticeHref, noticeText } from './model'
import type { ClientNotice } from './model'

const ICON = {
  critical: { Icon: OctagonAlert, tone: 'text-neg-500' },
  important: { Icon: AlertTriangle, tone: 'text-warn-500' },
  info: { Icon: Bell, tone: 'text-accent-500' },
} as const

export function NoticeItem({
  notice,
  fresh = false,
  onAnswer,
  pending = false,
}: {
  notice: ClientNotice
  /** Was unread when the page opened: it keeps its mark while it is read. */
  fresh?: boolean
  onAnswer: (key: string) => void
  pending?: boolean
}) {
  const { t, i18n } = useTranslation()
  const { Icon, tone } = ICON[notice.severity]
  const text = noticeText(notice, i18n.language)
  const answer = needsAnswer(notice)
  return (
    <div className="flex items-start gap-3" data-notice={notice.kind}>
      <Icon aria-hidden className={`mt-0.5 size-5 shrink-0 ${tone}`} />
      <div className="min-w-0 flex-1">
        <p className={`text-body text-slate-800 ${fresh || answer ? 'font-semibold' : 'font-medium'}`}>
          {(fresh || answer) && <span className="sr-only">{t('portal.notices.unread')}: </span>}
          {t(`portal.notices.kinds.${notice.kind}.title`, text)}
        </p>
        {hasDetail(notice.kind, text) && (
          <p className="mt-1 max-w-3xl text-small leading-relaxed text-slate-600">
            {t(`portal.notices.kinds.${notice.kind}.detail`, text)}
          </p>
        )}
        <p className="mt-1 text-caption text-slate-500">
          {[
            formatMoment(notice.at, i18n.language),
            notice.policy_number ? t('portal.notices.policy', { policy: notice.policy_number }) : null,
            notice.severity === 'critical' && notice.seen_at
              ? t('portal.notices.answered', { date: formatMoment(notice.seen_at, i18n.language) })
              : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
          {answer && (
            <Button size="sm" loading={pending} onClick={() => onAnswer(notice.notice_key)}>
              {t('portal.notices.answer')}
            </Button>
          )}
          <Link
            to={noticeHref(notice)}
            className="inline-flex min-h-6 items-center text-small font-semibold text-accent-700 hover:underline"
          >
            {t('portal.notices.open')}
          </Link>
        </div>
      </div>
    </div>
  )
}
