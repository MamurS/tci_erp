/** Staff, on the limit request: when each of its decisions became visible to
 * the policyholder and who read it. Renders nothing before the first one. */

import { useTranslation } from 'react-i18next'

import { Card, SectionTitle } from '../../components/ui'
import { formatMoment } from '../../lib/format'
import { useLimitNoticeEmails } from '../clientEmails/api'
import { useLimitNoticeReceipts } from './api'

export function NoticeReceipts({ requestId }: { requestId: string }) {
  const { t, i18n } = useTranslation()
  const { data } = useLimitNoticeReceipts(requestId)
  const { data: emails } = useLimitNoticeEmails(requestId)
  if (!data || data.length === 0) return null
  return (
    <Card className="p-5" data-notice-receipts>
      <SectionTitle hint={t('limits.notices.hint')} className="mb-3">
        {t('limits.notices.title')}
      </SectionTitle>
      <ul className="flex flex-col gap-3 text-body">
        {data.map((r) => (
          <li key={r.decision_id}>
            <p className="text-slate-800">
              {t('limits.notices.reached', { date: formatMoment(r.reached_at, i18n.language) })}
            </p>
            <p className="text-small text-slate-600">
              {r.seen_at
                ? t('limits.notices.read', { name: r.seen_by ?? '', date: formatMoment(r.seen_at, i18n.language) })
                : r.portal_users === 0
                  ? t('limits.notices.nobody')
                  : t('limits.notices.unread')}
            </p>
            {emails
              ?.filter((e) => e.decision_id === r.decision_id)
              .map((e, i) => (
                <p key={i} className={`text-small ${e.status === 'failed' ? 'text-neg-500' : 'text-slate-600'}`}>
                  {t(`clientEmails.receipt.${e.status === 'sent' || e.status === 'failed' ? e.status : 'waiting'}`, {
                    name: e.person ?? '',
                    date: e.sent_at ? formatMoment(e.sent_at, i18n.language) : '',
                  })}
                </p>
              ))}
          </li>
        ))}
      </ul>
    </Card>
  )
}
