/** «Уведомления»: everything the policyholder was told, newest first. Opening
 * the page reads the ordinary ones; a critical one is answered by itself. */

import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button, Callout, Card, EmptyState, PageHeader, Spinner } from '../../components/ui'
import { useClientNotices, useMarkNoticesSeen } from './api'
import { readOnOpen } from './model'
import { NoticeItem } from './NoticeItem'

export function PortalNoticesPage() {
  const { t } = useTranslation()
  const { data, isLoading, isError, refetch } = useClientNotices()
  const seen = useMarkNoticesSeen()
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set())
  const sent = useRef(new Set<string>())
  const { mutate } = seen

  // Recorded once per notice, and never retried in a loop if it is refused.
  useEffect(() => {
    const keys = readOnOpen(data ?? []).filter((key) => !sent.current.has(key))
    if (keys.length === 0) return
    for (const key of keys) sent.current.add(key)
    setFresh((before) => new Set([...before, ...keys]))
    mutate(keys)
  }, [data, mutate])

  if (isLoading) return <Spinner label={t('common.loading')} />
  return (
    <div className="space-y-6">
      <PageHeader title={t('portal.notices.title')} subtitle={t('portal.notices.subtitle')} />
      {isError && (
        <Callout
          tone="neg"
          title={t('portal.notices.failed')}
          action={
            <Button size="sm" variant="secondary" onClick={() => void refetch()}>
              {t('errors.render.retry')}
            </Button>
          }
        />
      )}
      {seen.isError && <Callout tone="neg" title={t('portal.notices.answerFailed')} />}
      {!isError && (data ?? []).length === 0 && (
        <EmptyState title={t('portal.notices.empty')} hint={t('portal.notices.emptyHint')} />
      )}
      {(data ?? []).length > 0 && (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-slate-100">
            {(data ?? []).map((notice) => (
              <li
                key={notice.notice_key}
                className={`px-5 py-4 ${fresh.has(notice.notice_key) || notice.unread ? 'bg-accent-50/60' : ''}`}
              >
                <NoticeItem
                  notice={notice}
                  fresh={fresh.has(notice.notice_key)}
                  pending={seen.isPending && seen.variables?.includes(notice.notice_key)}
                  onAnswer={(key) => seen.mutate([key])}
                />
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  )
}
