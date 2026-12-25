/** Staff, on the limit request: when each of its decisions became visible to
 * the policyholder and who read it. Renders nothing before the first one. */

import { useTranslation } from 'react-i18next'

import { Card, SectionTitle } from '../../components/ui'
import { formatMoment } from '../../lib/format'
import { useLimitNoticeReceipts } from './api'

export function NoticeReceipts({ requestId }: { requestId: string }) {
  const { t, i18n } = useTranslation()
  const { data } = useLimitNoticeReceipts(requestId)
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
          </li>
        ))}
      </ul>
    </Card>
  )
}
