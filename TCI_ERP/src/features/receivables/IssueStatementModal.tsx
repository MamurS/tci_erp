/** A statement before it is sent: whom, which currency and period, and every
 * line the database finds for it. Sent, its figures never change. */

import { FileCheck2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import {
  Button,
  Callout,
  DateInput,
  Field,
  Modal,
  Select,
  Spinner,
  Textarea,
} from '../../components/ui'
import { todayIso } from '../../components/ui/dateEntry'
import { refusalOr } from '../../lib/optimistic'
import { usePolicies } from '../policies/api'
import { useIssueStatement, useStatementPreview, useStatements } from './api'
import { suggestedPeriod, waitingStatement } from './model'
import { BalanceWords, LedgerTable } from './parts'

export function IssueStatementModal({
  entityId,
  currency,
  onClose,
  onIssued,
}: {
  entityId: string | null
  currency: string | null
  onClose: () => void
  onIssued: (id: string) => void
}) {
  const { t } = useTranslation()
  const today = todayIso()
  const { data: policies } = usePolicies()
  const { data: statements } = useStatements()
  const issue = useIssueStatement()

  /** A policyholder in each currency they hold a policy in. */
  const accounts = useMemo(() => {
    const out = new Map<string, { entityId: string; currency: string; name: string }>()
    for (const p of policies ?? [])
      if (p.status !== 'draft' && p.status !== 'annulled')
        out.set(`${p.entity_id}/${p.currency_code}`, {
          entityId: p.entity_id,
          currency: p.currency_code,
          name: p.legal_entities?.name ?? '',
        })
    return [...out].sort((a, b) => a[1].name.localeCompare(b[1].name))
  }, [policies])

  const linked = accounts.find(
    ([, a]) => a.entityId === entityId && (!currency || a.currency === currency),
  )?.[0]
  const [picked, setPicked] = useState<string | null>(null)
  const key = picked ?? linked ?? ''
  const account = accounts.find(([k]) => k === key)?.[1]
  const offered = account
    ? suggestedPeriod(statements ?? [], account.entityId, account.currency, today)
    : { from: '', to: '' }
  const [typed, setTyped] = useState<{ from?: string; to?: string }>({})
  const from = typed.from ?? offered.from
  const to = typed.to ?? offered.to
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const { data: figures, isFetching } = useStatementPreview(
    account?.entityId ?? '',
    account?.currency ?? '',
    from,
    to,
  )
  const waiting =
    account && waitingStatement(statements ?? [], account.entityId, account.currency)
  const empty = !!figures && !figures.lines.length && figures.opening === 0
  const ready = !!account && !!figures && !isFetching && !waiting && !empty

  const submit = async () => {
    if (!account) return
    setError(null)
    try {
      const id = await issue.mutateAsync({
        entityId: account.entityId,
        currency: account.currency,
        from,
        to,
        note: note.trim(),
      })
      onClose()
      onIssued(id)
    } catch (failure) {
      setError(refusalOr(failure, 'common.saveFailed'))
    }
  }

  return (
    <Modal
      open
      size="xl"
      icon={<FileCheck2 />}
      title={t('receivables.issue.title')}
      description={t('receivables.issue.hint')}
      unsaved={note !== ''}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button onClick={() => void submit()} loading={issue.isPending} disabled={!ready}>
            {t('receivables.issue.submit')}
          </Button>
        </>
      }
    >
      {error && <Callout tone="neg" title={t(error)} />}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label={t('policies.fields.policyholder')} className="sm:col-span-2">
          <Select
            value={key}
            onChange={(e) => {
              setPicked(e.target.value)
              setTyped({})
            }}
          >
            <option value="">{t('common.notSelected')}</option>
            {accounts.map(([k, a]) => (
              <option key={k} value={k}>
                {a.name} · {a.currency}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('receivables.issue.from')}>
          <DateInput value={from} onChange={(v) => setTyped({ ...typed, from: v })} max={to || today} />
        </Field>
        <Field label={t('receivables.issue.to')}>
          <DateInput value={to} onChange={(v) => setTyped({ ...typed, to: v })} min={from} max={today} />
        </Field>
      </div>
      {waiting && (
        <Callout
          tone="warn"
          title={
            <>
              {t('receivables.issue.waiting', { number: waiting.statement_number })}{' '}
              <Link
                to={`/premium/statements/${waiting.id}`}
                onClick={onClose}
                className="font-medium text-accent-700 hover:underline"
              >
                {t('common.open')}
              </Link>
            </>
          }
        />
      )}
      {!account ? (
        <p className="text-small text-slate-600">{t('receivables.issue.choose')}</p>
      ) : !figures ? (
        <Spinner label={t('common.loading')} />
      ) : empty ? (
        <Callout tone="info" title={t('receivables.errors.statementEmpty')} />
      ) : (
        <>
          <p className="text-headline" data-preview-closing>
            <BalanceWords value={figures.closing} currency={account.currency} />
          </p>
          <LedgerTable figures={figures} from={from} />
        </>
      )}
      <Field label={t('receivables.issue.note')}>
        <Textarea rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </Modal>
  )
}
