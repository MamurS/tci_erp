/** The policy's «Аддендумы» tab: every change of the terms, newest first, with
 * who answered and from when it holds. */

import { CircleX, FileCheck, Handshake, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useAuth } from '../../../auth/AuthContext'
import {
  Badge,
  Button,
  Callout,
  Card,
  ChoiceCards,
  DateInput,
  EmptyState,
  Field,
  LinkButton,
  Modal,
  SectionTitle,
  Spinner,
  Textarea,
} from '../../../components/ui'
import { formatDate } from '../../../lib/format'
import { refusalOr } from '../../../lib/optimistic'
import { hasRole } from '../../../lib/roles'
import { mayWritePolicies } from '../statusMachine'
import type { PolicyWithRefs } from '../types'
import { usePolicyEndorsements, useRecordEndorsementAnswer, useWithdrawEndorsement } from './api'
import { ChangesTable } from './ChangesTable'
import { endorsementTone, mayEndorse } from './model'
import type { StaffEndorsement } from './model'

export function EndorsementsTab({ policy, today, onNew }: { policy: PolicyWithRefs; today: string; onNew: () => void }) {
  const { t, i18n } = useTranslation()
  const { roles, session } = useAuth()
  const me = session?.user.id
  const { data, isLoading, isError } = usePolicyEndorsements(policy.id)
  const [answering, setAnswering] = useState<StaffEndorsement | null>(null)
  const [withdrawing, setWithdrawing] = useState<StaffEndorsement | null>(null)

  if (isLoading) return <Spinner label={t('common.loading')} />
  if (isError) return <Callout tone="neg" title={t('policies.endorsements.failed')} />
  const list = data ?? []
  const writes = mayWritePolicies(roles)
  const open = list.some((e) => e.status === 'proposed')
  const day = (value: string | null) => (value ? formatDate(value, i18n.language) : '')

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-3xl text-small text-slate-600">{t('policies.endorsements.intro')}</p>
        {writes && mayEndorse(policy.status) && (
          <Button onClick={onNew} disabled={open} title={open ? t('policies.endorsements.errors.open') : undefined}>
            {t('policies.endorsements.new')}
          </Button>
        )}
      </div>
      {list.length === 0 ? (
        <EmptyState title={t('policies.endorsements.empty')} hint={t('policies.endorsements.emptyHint')} />
      ) : (
        list.map((e) => (
          <Card key={e.id} className="p-5" data-endorsement={e.status}>
            <SectionTitle
              className="mb-2"
              actions={
                <Badge tone={endorsementTone(e.status)}>{t(`policies.endorsements.statuses.${e.status}`)}</Badge>
              }
            >
              {t('policies.endorsements.title', { number: e.endorsement_number })}
            </SectionTitle>
            <p className="mb-3 text-small text-slate-600">
              {e.status === 'agreed'
                ? t(e.in_force_from! > today ? 'policies.endorsements.willHold' : 'policies.endorsements.holds', { date: day(e.in_force_from) })
                : t('policies.endorsements.proposedFor', { date: day(e.effective_date) })}
              {' · '}
              {t('policies.endorsements.proposedAt', { date: day(e.proposed_at) })}
            </p>
            <ChangesTable changes={e.changes} currency={policy.currency_code} t={t} locale={i18n.language} />
            <p className="mt-3 text-small text-slate-700">
              <span className="text-slate-500">{t('policies.endorsements.reason')}: </span>
              {e.reason}
            </p>
            {e.answered_at && (
              <p className="mt-1 text-small text-slate-700">
                <span className="text-slate-500">
                  {t(`policies.endorsements.answers.${e.status}_${e.answered_via ?? 'staff'}`, { date: day(e.answered_at) })}
                </span>
                {e.answer_note && <> {e.answer_note}</>}
              </p>
            )}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {e.status === 'proposed' && hasRole(roles, 'commercial_underwriter', 'sales') && (
                <Button
                  size="sm"
                  onClick={() => setAnswering(e)}
                  disabled={e.proposed_by === me}
                  title={e.proposed_by === me ? t('policies.endorsements.errors.fourEyes') : undefined}
                >
                  {t('policies.endorsements.recordAnswer')}
                </Button>
              )}
              {e.status === 'proposed' && writes && (
                <Button size="sm" variant="secondary" onClick={() => setWithdrawing(e)}>
                  {t('policies.endorsements.withdraw')}
                </Button>
              )}
              {(e.status === 'proposed' || e.status === 'agreed') && (
                <LinkButton size="sm" variant="secondary" to={`/policies/${policy.id}/endorsements/${e.id}/print`}>
                  {t('policies.endorsements.print')}
                </LinkButton>
              )}
            </div>
            {e.status === 'proposed' && e.proposed_by === me && (
              <p className="mt-2 text-caption text-slate-500">{t('policies.endorsements.errors.fourEyes')}</p>
            )}
          </Card>
        ))
      )}
      {answering && <AnswerModal endorsement={answering} today={today} onClose={() => setAnswering(null)} />}
      {withdrawing && <WithdrawModal endorsement={withdrawing} onClose={() => setWithdrawing(null)} />}
    </div>
  )
}

/** The answer came on paper or by letter: somebody else than the author
 * records it, with the document that proves it. */
function AnswerModal({ endorsement, today, onClose }: { endorsement: StaffEndorsement; today: string; onClose: () => void }) {
  const { t } = useTranslation()
  const record = useRecordEndorsementAnswer()
  const [accept, setAccept] = useState(true)
  const [date, setDate] = useState(today)
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const submit = async () => {
    setError(null)
    try {
      await record.mutateAsync({ id: endorsement.id, accept, consentDate: accept ? date : null, note })
      onClose()
    } catch (failure) {
      setError(refusalOr(failure, 'common.saveFailed'))
    }
  }
  return (
    <Modal
      beside
      icon={<FileCheck />}
      open
      onClose={onClose}
      title={t('policies.endorsements.recordTitle', { number: endorsement.endorsement_number })}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button onClick={() => void submit()} loading={record.isPending} disabled={!note.trim() || (accept && !date)}>
            {t(accept ? 'policies.endorsements.recordAgreed' : 'policies.endorsements.recordDeclined')}
          </Button>
        </>
      }
    >
      <p className="text-small text-slate-600">{t('policies.endorsements.recordHint')}</p>
      <ChoiceCards
        value={accept ? 'yes' : 'no'}
        columns={2}
        label={t('policies.endorsements.recordAnswer')}
        options={[
          { key: 'yes', title: t('policies.endorsements.agrees'), icon: <Handshake />, tone: 'success' },
          { key: 'no', title: t('policies.endorsements.declines'), icon: <CircleX />, tone: 'danger' },
        ]}
        onChange={(key) => setAccept(key === 'yes')}
      />
      {accept && (
        <Field label={t('policies.endorsements.consentDate')}>
          <DateInput value={date} min={endorsement.proposed_at.slice(0, 10)} max={today} onChange={setDate} />
        </Field>
      )}
      <Field label={t('policies.endorsements.document')} hint={t('policies.endorsements.documentHint')}>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
      </Field>
      {error && (
        <p className="text-small text-neg-500" role="alert">
          {t(error)}
        </p>
      )}
    </Modal>
  )
}

function WithdrawModal({ endorsement, onClose }: { endorsement: StaffEndorsement; onClose: () => void }) {
  const { t } = useTranslation()
  const withdraw = useWithdrawEndorsement()
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const submit = async () => {
    setError(null)
    try {
      await withdraw.mutateAsync({ id: endorsement.id, reason })
      onClose()
    } catch (failure) {
      setError(refusalOr(failure, 'common.saveFailed'))
    }
  }
  return (
    <Modal
      beside
      icon={<Undo2 />}
      tone="danger"
      open
      onClose={onClose}
      title={t('policies.endorsements.withdrawTitle', { number: endorsement.endorsement_number })}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="danger" onClick={() => void submit()} loading={withdraw.isPending} disabled={!reason.trim()}>
            {t('policies.endorsements.withdraw')}
          </Button>
        </>
      }
    >
      <Field label={t('policies.endorsements.withdrawReason')}>
        <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} />
      </Field>
      {error && (
        <p className="text-small text-neg-500" role="alert">
          {t(error)}
        </p>
      )}
    </Modal>
  )
}
