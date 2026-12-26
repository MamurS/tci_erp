/** The writes of «Расчёты по премии», each one function of the database; a
 * refusal stays in the dialog, in words. */

import { CalendarClock, FilePlus2, Handshake, Undo2, WalletCards } from 'lucide-react'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import {
  AmountInput,
  Button,
  Callout,
  ChoiceCards,
  Chips,
  DateInput,
  Field,
  FieldGroup,
  Input,
  Modal,
  Textarea,
} from '../../components/ui'
import { todayIso } from '../../components/ui/dateEntry'
import { formatAmount, formatDate } from '../../lib/format'
import { refusalOr } from '../../lib/optimistic'
import {
  useAnswerStatement,
  useBillAdditional,
  useCancelBill,
  useCancelStatement,
  useRecordFollowup,
  useRecordRefund,
} from './api'
import { CHANNELS } from './model'
import type { AdditionalPremium, Channel, Statement, ToReturn } from './model'

const inDays = (days: number) => {
  const d = new Date(`${todayIso()}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** The frame they share: what is asked, one outcome, one refusal. */
function WriteDialog({
  icon,
  title,
  description,
  submit,
  danger = false,
  ready,
  unsaved,
  write,
  onClose,
  children,
}: {
  icon: ReactNode
  title: string
  description?: string
  submit: string
  danger?: boolean
  ready: boolean
  unsaved: boolean
  write: () => Promise<unknown>
  onClose: () => void
  children: ReactNode
}) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const send = async () => {
    setError(null)
    setBusy(true)
    try {
      await write()
      onClose()
    } catch (failure) {
      setError(refusalOr(failure, 'common.saveFailed'))
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      size="form"
      tone={danger ? 'danger' : undefined}
      icon={icon}
      title={title}
      description={description}
      unsaved={unsaved}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            onClick={() => void send()}
            loading={busy}
            disabled={!ready}
          >
            {submit}
          </Button>
        </>
      }
    >
      {error && <Callout tone="neg" title={t(error)} />}
      {children}
    </Modal>
  )
}

export function BillAdditionalDialog({
  row,
  onClose,
}: {
  row: AdditionalPremium
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const bill = useBillAdditional()
  const [invoice, setInvoice] = useState(`INV-${row.policy_number}-A`)
  const [on, setOn] = useState(todayIso())
  const [dueOn, setDueOn] = useState(inDays(14))
  const [note, setNote] = useState('')
  const money = (v: number) => `${formatAmount(v, locale, 2)} ${row.currency_code}`
  return (
    <WriteDialog
      icon={<FilePlus2 />}
      title={t('receivables.additional.title', { amount: money(row.unbilled) })}
      description={`${row.entity_name} · ${row.policy_number}`}
      submit={t('receivables.additional.submit')}
      ready={!!invoice.trim() && !!on && !!dueOn && dueOn >= on}
      unsaved={note !== ''}
      write={() =>
        bill.mutateAsync({
          policyId: row.policy_id,
          invoice: invoice.trim(),
          dueOn,
          on,
          note: note.trim(),
        })
      }
      onClose={onClose}
    >
      <p className="text-body text-slate-600">
        {t('receivables.additional.explain', {
          due: money(row.due_total),
          billed: money(row.billed_total),
        })}
      </p>
      <Field label={t('premium.fields.invoiceNumber')}>
        <Input value={invoice} maxLength={64} onChange={(e) => setInvoice(e.target.value)} />
      </Field>
      <Field label={t('premium.fields.invoiceDate')}>
        <DateInput value={on} onChange={setOn} max={todayIso()} />
      </Field>
      <Field label={t('receivables.fields.payBy')}>
        <DateInput value={dueOn} onChange={setDueOn} min={on} />
      </Field>
      <Field label={t('premium.fields.note')}>
        <Textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </WriteDialog>
  )
}

export function RefundDialog({ row, onClose }: { row: ToReturn; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const refund = useRecordRefund()
  const [amount, setAmount] = useState(String(row.credit))
  const [on, setOn] = useState(todayIso())
  const [reference, setReference] = useState('')
  const [note, setNote] = useState('')
  const value = Number(amount)
  const tooMuch = Math.round(value * 100) > Math.round(row.credit * 100)
  const most = `${formatAmount(row.credit, locale, 2)} ${row.currency_code}`
  return (
    <WriteDialog
      icon={<WalletCards />}
      title={t('receivables.refund.title')}
      description={`${row.entity_name} · ${row.policy_number}`}
      submit={t('receivables.refund.submit')}
      ready={value > 0 && !tooMuch && !!on && !!reference.trim()}
      unsaved={reference !== '' || note !== ''}
      write={() =>
        refund.mutateAsync({
          policyId: row.policy_id,
          amount: value,
          on,
          reference: reference.trim(),
          note: note.trim(),
        })
      }
      onClose={onClose}
    >
      <p className="text-body text-slate-600">{t('receivables.refund.hint')}</p>
      <Field
        label={t('premium.fields.amount')}
        hint={t('receivables.refund.most', { amount: most })}
        error={tooMuch ? t('receivables.refund.most', { amount: most }) : undefined}
      >
        <AmountInput
          value={amount}
          onChange={setAmount}
          suffix={row.currency_code}
          decimals={2}
          invalid={tooMuch}
        />
      </Field>
      <Field label={t('premium.fields.paymentDate')}>
        <DateInput value={on} onChange={setOn} max={todayIso()} />
      </Field>
      <Field label={t('premium.fields.reference')}>
        <Input value={reference} maxLength={200} onChange={(e) => setReference(e.target.value)} />
      </Field>
      <Field label={t('premium.fields.note')}>
        <Textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </WriteDialog>
  )
}

export function FollowupDialog({
  entityId,
  name,
  onClose,
}: {
  entityId: string
  name: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const record = useRecordFollowup()
  const [channel, setChannel] = useState<Channel>('call')
  const [contactedOn, setContactedOn] = useState(todayIso())
  const [promisedOn, setPromisedOn] = useState('')
  const [note, setNote] = useState('')
  return (
    <WriteDialog
      icon={<CalendarClock />}
      title={t('receivables.followup.title')}
      description={name}
      submit={t('receivables.followup.submit')}
      ready={!!note.trim() && !!contactedOn}
      unsaved={note !== ''}
      write={() =>
        record.mutateAsync({ entityId, channel, note: note.trim(), promisedOn, contactedOn })
      }
      onClose={onClose}
    >
      <FieldGroup label={t('receivables.followup.channel')}>
        <Chips
          label={t('receivables.followup.channel')}
          value={channel}
          options={CHANNELS.map((key) => ({ key, label: t(`receivables.channels.${key}`) }))}
          onChange={setChannel}
        />
      </FieldGroup>
      <Field label={t('receivables.followup.contactedOn')}>
        <DateInput value={contactedOn} onChange={setContactedOn} max={todayIso()} />
      </Field>
      <Field
        label={t('receivables.followup.promisedOn')}
        hint={t('receivables.followup.promisedHint')}
      >
        <DateInput value={promisedOn} onChange={setPromisedOn} min={todayIso()} />
      </Field>
      <Field label={t('receivables.followup.note')}>
        <Textarea
          rows={3}
          maxLength={2000}
          value={note}
          placeholder={t('receivables.followup.notePlaceholder')}
          onChange={(e) => setNote(e.target.value)}
        />
      </Field>
    </WriteDialog>
  )
}

/** Cancels a bill or a statement: the reason stays in the record. */
export function CancelDialog({
  kind,
  id,
  name,
  onClose,
}: {
  kind: 'cancelBill' | 'cancelStatement'
  id: string
  name: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const bill = useCancelBill()
  const statement = useCancelStatement()
  const [reason, setReason] = useState('')
  return (
    <WriteDialog
      danger
      icon={<Undo2 />}
      title={t(`receivables.${kind}.title`)}
      description={name}
      submit={t(`receivables.${kind}.submit`)}
      ready={!!reason.trim()}
      unsaved={reason !== ''}
      write={() =>
        (kind === 'cancelBill' ? bill : statement).mutateAsync({ id, reason: reason.trim() })
      }
      onClose={onClose}
    >
      <p className="text-body text-slate-600">{t(`receivables.${kind}.hint`)}</p>
      <Field label={t('premium.fields.reason')}>
        <Textarea
          rows={2}
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </Field>
    </WriteDialog>
  )
}

/** The policyholder's answer: their own in the portal, or on paper. */
export function AnswerDialog({
  statement: s,
  client,
  agreed: preset,
  onClose,
}: {
  statement: Statement
  client: boolean
  agreed: boolean | null
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const answer = useAnswerStatement(client)
  const [choice, setChoice] = useState<'agree' | 'disagree' | null>(
    preset === null ? null : preset ? 'agree' : 'disagree',
  )
  const [balance, setBalance] = useState('')
  const [comment, setComment] = useState('')
  const who = client ? 'client' : 'paper'
  const closing = `${formatAmount(s.closing_balance, locale, 2)} ${s.currency_code}`
  return (
    <WriteDialog
      icon={<Handshake />}
      title={t(`receivables.answer.${who}.title`)}
      description={`${s.statement_number} · ${formatDate(s.period_to, locale)} · ${closing}`}
      submit={t(
        choice === 'disagree'
          ? 'receivables.answer.submitDisagree'
          : 'receivables.answer.submitAgree',
      )}
      ready={choice === 'agree' || (choice === 'disagree' && !!comment.trim())}
      unsaved={comment !== '' || balance !== ''}
      write={() =>
        answer.mutateAsync({
          id: s.id,
          agreed: choice === 'agree',
          balance: choice === 'disagree' && balance !== '' ? Number(balance) : null,
          comment: comment.trim(),
        })
      }
      onClose={onClose}
    >
      <ChoiceCards
        label={t(`receivables.answer.${who}.title`)}
        value={choice}
        onChange={setChoice}
        columns={2}
        options={(['agree', 'disagree'] as const).map((key) => ({
          key,
          title: t(`receivables.answer.${key}`),
          description: t(`receivables.answer.${key}Hint`, { amount: closing }),
          tone: key === 'agree' ? 'success' : 'warning',
        }))}
      />
      {choice === 'disagree' && (
        <Field
          label={t(`receivables.answer.${who}.balance`)}
          hint={t('receivables.answer.balanceHint')}
        >
          <AmountInput
            value={balance}
            onChange={setBalance}
            suffix={s.currency_code}
            decimals={2}
            allowNegative
          />
        </Field>
      )}
      {choice !== null && (
        <Field
          label={t(
            choice === 'disagree'
              ? 'receivables.answer.commentRequired'
              : 'receivables.answer.comment',
          )}
        >
          <Textarea
            rows={3}
            maxLength={2000}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
        </Field>
      )}
    </WriteDialog>
  )
}
