/** Asking for a payment to a policyholder under sanctions, and a director's
 * answer to it. */

import { Ban, CircleCheck, ShieldAlert } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { AmountInput, Callout, ChoiceCards, Field, Textarea } from '../../components/ui'
import { WriteDialog } from '../../components/ui/WriteDialog'
import { formatAmount } from '../../lib/format'
import { useAnswerPermit, useRequestPermit } from './api'
import type { PaymentTarget } from './api'
import type { Permit } from './model'

export function RequestPermitDialog({
  target,
  name,
  owed,
  currency,
  onClose,
}: {
  target: PaymentTarget
  name: string
  owed: number
  currency: string
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const request = useRequestPermit()
  const [amount, setAmount] = useState(String(owed))
  const [reason, setReason] = useState('')
  const value = Number(amount || 0)
  const tooMuch = Math.round(value * 100) > Math.round(owed * 100)
  const most = t('permits.ask.most', { amount: `${formatAmount(owed, i18n.language, 2)} ${currency}` })
  return (
    <WriteDialog
      icon={<ShieldAlert />}
      title={t('permits.ask.title')}
      description={name}
      submit={t('permits.ask.submit')}
      ready={value > 0 && !tooMuch && reason.trim() !== ''}
      unsaved={reason !== ''}
      write={() => request.mutateAsync({ target, amount: value, reason: reason.trim() })}
      onClose={onClose}
    >
      <p className="text-body text-slate-600">{t('permits.ask.hint')}</p>
      <Field label={t('permits.ask.amount')} hint={most} error={tooMuch ? most : undefined}>
        <AmountInput value={amount} onChange={setAmount} suffix={currency} decimals={2} invalid={tooMuch} />
      </Field>
      <Field label={t('permits.ask.reason')} hint={t('permits.ask.reasonHint')}>
        <Textarea rows={4} maxLength={2000} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </WriteDialog>
  )
}

export function AnswerPermitDialog({ permit, onClose }: { permit: Permit; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const answer = useAnswerPermit()
  const [choice, setChoice] = useState<'allow' | 'refuse' | null>(null)
  const [reason, setReason] = useState('')
  const money = `${formatAmount(permit.amount, i18n.language, 2)} ${permit.currency_code}`
  return (
    <WriteDialog
      icon={<ShieldAlert />}
      title={t('permits.answer.title', { amount: money })}
      description={`${permit.entity_name} · ${permit.claim_number ?? permit.policy_number}`}
      submit={t(choice === 'refuse' ? 'permits.answer.refuse' : 'permits.answer.allow')}
      danger={choice === 'refuse'}
      ready={choice !== null && reason.trim() !== ''}
      unsaved={reason !== ''}
      write={() => answer.mutateAsync({ id: permit.id, allow: choice === 'allow', reason: reason.trim() })}
      onClose={onClose}
    >
      <div>
        <p className="text-small text-slate-500">{t('permits.whyAsked')}</p>
        <p className="text-body whitespace-pre-line text-slate-800 wrap-anywhere">{permit.reason}</p>
      </div>
      <ChoiceCards
        label={t('permits.answer.label')}
        value={choice}
        onChange={setChoice}
        columns={2}
        options={[
          { key: 'allow', icon: <CircleCheck />, title: t('permits.answer.allow'), description: t('permits.answer.allowHint') },
          { key: 'refuse', icon: <Ban />, title: t('permits.answer.refuse'), description: t('permits.answer.refuseHint'), tone: 'danger' },
        ]}
      />
      <Field label={t('permits.answer.reason')}>
        <Textarea rows={3} maxLength={2000} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      <Callout tone="warn" title={t('permits.law')} />
    </WriteDialog>
  )
}
