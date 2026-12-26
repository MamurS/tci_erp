/** One reconciliation statement: the balance, the policyholder's answer and
 * every line. The portal opens the same page for the policyholder, who
 * answers there. */

import { Printer } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router-dom'

import { useAuth } from '../../auth/AuthContext'
import {
  Button,
  Callout,
  Card,
  DetailHeader,
  EmptyState,
  KeyFigures,
  LinkButton,
  Spinner,
} from '../../components/ui'
import { EM_DASH, formatAmount, formatDate, formatPeriod } from '../../lib/format'
import { useStatements } from './api'
import { AnswerDialog, CancelDialog } from './dialogs'
import { disagreement, mayBill, mayContact, owedBy } from './model'
import { LedgerTable, StatementBadge } from './parts'

export function StatementPage({ client = false }: { client?: boolean }) {
  const { statementId = '' } = useParams()
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const { roles } = useAuth()
  const { data, isLoading } = useStatements(client)
  const [answering, setAnswering] = useState<boolean | null | undefined>(undefined)
  const [cancelling, setCancelling] = useState(false)
  if (isLoading) return <Spinner label={t('common.loading')} />
  const s = data?.find((x) => x.id === statementId)
  const list = client ? '/portal/premium' : '/premium?view=statements'
  if (!s)
    return (
      <Card className="p-6">
        <EmptyState
          pictogram="search"
          title={t('receivables.statement.notFound')}
          action={
            <Link to={list} className="font-medium text-accent-700 hover:underline">
              {t('receivables.statement.back')}
            </Link>
          }
        />
      </Card>
    )
  const money = (v: number) => `${formatAmount(Math.abs(v), locale, 2)} ${s.currency_code}`
  const difference = disagreement(s)
  const waits = s.status === 'issued'
  return (
    <div>
      <DetailHeader
        eyebrow={`${t('receivables.columns.statement')} · ${s.entity_name}`}
        title={s.statement_number}
        status={<StatementBadge status={s.status} />}
        meta={[
          formatPeriod(s.period_from, s.period_to, locale),
          s.currency_code,
          ...(client
            ? []
            : [
                <Link
                  key="company"
                  to={`/entities/${s.entity_id}`}
                  className="font-medium text-accent-700 hover:underline"
                >
                  {s.entity_name}
                </Link>,
              ]),
        ]}
        actions={
          <>
            <LinkButton
              variant="secondary"
              to={`${client ? '/portal/premium' : '/premium'}/statements/${s.id}/print`}
            >
              <Printer aria-hidden />
              {t('receivables.statement.print')}
            </LinkButton>
            {!client && mayBill(roles) && (waits || s.status === 'disputed') && (
              <Button variant="danger" onClick={() => setCancelling(true)}>
                {t('receivables.cancelStatement.submit')}
              </Button>
            )}
            {!client && mayContact(roles) && waits && (
              <Button onClick={() => setAnswering(null)}>
                {t('receivables.answer.paper.open')}
              </Button>
            )}
          </>
        }
      />
      {client && waits && (
        <Card className="mb-6 flex flex-wrap items-center justify-between gap-4 p-5" data-answer>
          <div className="min-w-0">
            <p className="text-title font-semibold text-slate-800">
              {t('receivables.answer.client.ask')}
            </p>
            <p className="text-small text-slate-600">{t('receivables.answer.client.hint')}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setAnswering(false)}>
              {t('receivables.answer.disagree')}
            </Button>
            <Button onClick={() => setAnswering(true)}>{t('receivables.answer.agree')}</Button>
          </div>
        </Card>
      )}
      {s.status === 'cancelled' && (
        <Callout
          tone="neg"
          className="mb-6"
          title={t('receivables.statement.cancelled', {
            date: formatDate(s.cancelled_at ?? null, locale),
          })}
        >
          {s.cancel_reason}
        </Callout>
      )}
      {(s.status === 'confirmed' || s.status === 'disputed') && (
        <Callout
          tone={s.status === 'confirmed' ? 'pos' : 'warn'}
          className="mb-6"
          title={t(`receivables.statement.${s.status}`, {
            date: formatDate(s.answered_at, locale),
          })}
        >
          {s.status === 'disputed' && difference !== null && (
            <p>
              {t('receivables.statement.difference', {
                theirs: `${formatAmount(s.their_balance!, locale, 2)} ${s.currency_code}`,
                difference: money(difference),
              })}
            </p>
          )}
          {s.their_comment && <p className="whitespace-pre-line">{s.their_comment}</p>}
        </Callout>
      )}
      <KeyFigures
        items={[
          {
            label: t('receivables.statement.closing'),
            value: money(s.closing_balance),
            meta: t(`receivables.${client ? 'owedByClient' : 'owedBy'}.${owedBy(s.closing_balance)}`),
          },
          { label: t('receivables.columns.billed'), value: money(s.figures.debit) },
          { label: t('receivables.columns.received'), value: money(s.figures.credit) },
          {
            label: t('receivables.columns.issuedOn'),
            value: formatDate(s.issued_at, locale) || EM_DASH,
            text: true,
          },
        ]}
      />
      {s.note && (
        <Callout tone="info" className="mb-6" title={t('premium.fields.note')}>
          {s.note}
        </Callout>
      )}
      <LedgerTable figures={s.figures} from={s.period_from} />
      {answering !== undefined && (
        <AnswerDialog
          statement={s}
          client={client}
          agreed={answering}
          onClose={() => setAnswering(undefined)}
        />
      )}
      {cancelling && (
        <CancelDialog
          kind="cancelStatement"
          id={s.id}
          name={`${s.statement_number} · ${s.entity_name}`}
          onClose={() => setCancelling(false)}
        />
      )}
    </div>
  )
}
