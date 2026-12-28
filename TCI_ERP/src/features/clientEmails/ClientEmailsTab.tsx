/** Admin › «Письма клиентам» (0130): the switch, the mailbox behind it, and
 * the log of what went out to whom. */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge, Button, COL, Callout, Card, ConfirmDialog, EmptyState, KeyFigures, SectionTitle, Segmented, SkeletonRows, Table } from '../../components/ui'
import { EM_DASH, formatAmount, formatDate, formatMoment } from '../../lib/format'
import { refusalOr } from '../../lib/optimistic'
import { ProvisioningError } from '../../lib/provisioning'
import { noticeText } from '../notices/model'
import { useClientEmailLog, useClientEmailState, useMailbox, useRetryClientEmail, useSendTestLetter, useSetClientEmails } from './api'
import { EMAIL_LANGUAGES, STATUS_TONE, failureReason, isStuck } from './model'
import type { ClientEmailRow, EmailLanguage } from './model'

const COLUMNS = [COL.moment, COL.fill, COL.fill, COL.review]
const SMTP_ERRORS = ['smtp_login_refused', 'smtp_unavailable', 'smtp_refused']
const LANGUAGE_LABELS: Record<EmailLanguage, string> = { ru: 'RU', uz: 'UZ', en: 'EN' }

export function ClientEmailsTab() {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const state = useClientEmailState()
  const mailbox = useMailbox()
  const setOn = useSetClientEmails()
  const [asking, setAsking] = useState(false)
  // Judged when the screen opens: a render reads no clock.
  const [now] = useState(() => Date.now())
  const s = state.data
  const figure = (n: number | undefined) => (n === undefined ? EM_DASH : formatAmount(n, locale))

  if (state.isError) return <Callout tone="neg" title={t('clientEmails.loadFailed')} />
  return (
    <div className="flex flex-col gap-5">
      <Card className="flex flex-col gap-4 p-5">
        <SectionTitle
          hint={t('clientEmails.hint')}
          actions={
            s && (
              <Button
                variant={s.enabled ? 'secondary' : 'primary'}
                disabled={!s.enabled && !mailbox.data?.configured}
                onClick={() => setAsking(true)}
              >
                {t(s.enabled ? 'clientEmails.state.turnOff' : 'clientEmails.state.turnOn')}
              </Button>
            )
          }
        >
          {t('clientEmails.title')}
        </SectionTitle>
        {s && (
          <Callout
            tone={s.enabled ? 'pos' : 'info'}
            title={
              s.enabled && s.since
                ? t('clientEmails.state.on', { date: formatDate(s.since, locale) })
                : t('clientEmails.state.off')
            }
          >
            {t(s.enabled ? 'clientEmails.state.onHint' : 'clientEmails.state.offHint')}
          </Callout>
        )}
        {s && isStuck(s, now) && (
          <Callout tone="warn" title={t('clientEmails.stuck', { date: formatMoment(s.waiting_since!, locale) })} />
        )}
        {setOn.isError && <Callout tone="neg" title={t(refusalOr(setOn.error, 'common.saveFailed'))} />}
      </Card>

      <Mailbox />

      <KeyFigures
        className=""
        items={[
          { label: t('clientEmails.figures.recipients'), value: figure(s?.recipients) },
          { label: t('clientEmails.figures.sent'), value: figure(s?.sent) },
          { label: t('clientEmails.figures.waiting'), value: figure(s?.waiting) },
          { label: t('clientEmails.figures.failed'), value: figure(s?.failed), tone: s?.failed ? 'neg' : 'default' },
        ]}
      />

      <Log />

      {s && (
        <ConfirmDialog
          open={asking}
          tone={s.enabled ? 'danger' : 'primary'}
          title={t(s.enabled ? 'clientEmails.state.confirmOff' : 'clientEmails.state.confirmOn')}
          message={
            s.enabled ? t('clientEmails.state.confirmOffText') : t('clientEmails.state.confirmOnText', { count: s.recipients })
          }
          confirmLabel={t(s.enabled ? 'clientEmails.state.turnOff' : 'clientEmails.state.turnOn')}
          pending={setOn.isPending}
          onConfirm={() => setOn.mutate(!s.enabled, { onSettled: () => setAsking(false) })}
          onCancel={() => setAsking(false)}
        />
      )}
    </div>
  )
}

function Mailbox() {
  const { t, i18n } = useTranslation()
  const mailbox = useMailbox()
  const test = useSendTestLetter()
  const [language, setLanguage] = useState<EmailLanguage>(
    EMAIL_LANGUAGES.find((l) => l === i18n.resolvedLanguage) ?? 'ru',
  )
  const box = mailbox.data
  const code = test.error instanceof ProvisioningError ? test.error.code : ''
  return (
    <Card className="flex flex-col gap-4 p-5">
      <SectionTitle>{t('clientEmails.sender.title')}</SectionTitle>
      {mailbox.isError && <Callout tone="warn" title={t('clientEmails.sender.down')} />}
      {box && !box.configured && (
        <Callout tone="warn" title={t('clientEmails.sender.missing')}>
          {t('clientEmails.sender.missingHint', { names: box.missing.join(', ') })}
        </Callout>
      )}
      {box?.configured && (
        <>
          <p className="text-body text-slate-800">{t('clientEmails.sender.ready', { sender: box.sender })}</p>
          <div className="flex flex-wrap items-center gap-3">
            <Segmented
              ariaLabel={t('clientEmails.sender.language')}
              value={language}
              options={EMAIL_LANGUAGES.map((l) => ({ key: l, label: LANGUAGE_LABELS[l] }))}
              onChange={(l) => setLanguage(l as EmailLanguage)}
            />
            <Button variant="secondary" loading={test.isPending} onClick={() => test.mutate(language)}>
              {t('clientEmails.sender.test')}
            </Button>
          </div>
        </>
      )}
      {test.data && !test.isPending && (
        <Callout tone="pos" title={t('clientEmails.sender.testSent', { address: test.data.address })} />
      )}
      {test.isError && (
        <Callout
          tone="neg"
          title={t(SMTP_ERRORS.includes(code) ? `clientEmails.errors.${code}` : 'clientEmails.sender.down')}
        />
      )}
    </Card>
  )
}

function Log() {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const { data: rows, isLoading, isError } = useClientEmailLog()
  const retry = useRetryClientEmail()

  if (isError) return <Callout tone="neg" title={t('clientEmails.loadFailed')} />
  return (
    <section className="flex flex-col gap-3">
      <SectionTitle>{t('clientEmails.log.title')}</SectionTitle>
      {retry.isError && <Callout tone="neg" title={t(refusalOr(retry.error, 'common.saveFailed'))} />}
      {rows?.length === 0 ? (
        <EmptyState title={t('clientEmails.log.empty')} hint={t('clientEmails.log.emptyHint')} />
      ) : (
        <Table id="client-emails" columns={COLUMNS}>
          <thead>
            <tr>
              <th>{t('clientEmails.log.when')}</th>
              <th>{t('clientEmails.log.recipient')}</th>
              <th>{t('clientEmails.log.about')}</th>
              <th>{t('clientEmails.log.status')}</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <SkeletonRows columns={COLUMNS.length} />
            ) : (
              rows?.map((row) => (
                <tr key={row.id} data-email={row.status}>
                  <td>{formatMoment(row.sent_at ?? row.created_at, locale)}</td>
                  <td>
                    <span className="block font-semibold text-slate-800">{row.company ?? EM_DASH}</span>
                    <span className="block text-caption break-all whitespace-normal text-slate-600">
                      {[row.person, row.address].filter(Boolean).join(' · ')}
                    </span>
                  </td>
                  <td>
                    <About row={row} />
                  </td>
                  <td>
                    <Badge tone={STATUS_TONE[row.status]}>{t(`clientEmails.status.${row.status}`)}</Badge>
                    {row.status !== 'sent' && failureReason(row.last_error) && (
                      <span className="mt-1 block text-caption whitespace-normal text-slate-600">
                        {t(`clientEmails.reasons.${failureReason(row.last_error)}`)}
                      </span>
                    )}
                    {row.status === 'failed' && (
                      <Button
                        size="sm"
                        variant="secondary"
                        className="mt-2"
                        loading={retry.isPending && retry.variables === row.id}
                        onClick={() => retry.mutate(row.id)}
                      >
                        {t('clientEmails.log.retry')}
                      </Button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </Table>
      )}
    </section>
  )
}

function About({ row }: { row: ClientEmailRow }) {
  const { t, i18n } = useTranslation()
  const [first] = row.notices
  if (!first) return <>{EM_DASH}</>
  return (
    <>
      <span className="block whitespace-normal text-slate-800">
        {t(`portal.notices.kinds.${first.kind}.title`, noticeText(first, i18n.language))}
      </span>
      {row.notices.length > 1 && (
        <span className="block text-caption text-slate-600">
          {t('clientEmails.log.more', { count: row.notices.length - 1 })}
        </span>
      )}
    </>
  )
}
