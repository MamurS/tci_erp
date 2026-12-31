/** Money in and out of a claim. A payment offers what is still owed with one
 * press; a recovery shows, while it is typed, how tci.record_recovery will
 * split it (indemnity.ts mirrors the rule). */

import { Banknote, Building2, HandCoins, Landmark } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { AmountInput, Button, Callout, Chips, ChoiceCards, DateInput, Field, FieldGroup, Input, Modal, Textarea } from '../../components/ui'
import { amountToPlain } from '../../components/ui/amount'
import { todayIso } from '../../components/ui/dateEntry'
import { formatAmount } from '../../lib/format'
import { useClaimPayee } from '../parties/api'
import { useRecordPayment, useRecordRecovery } from './api'
import { claimErrorKey } from './errors'
import { splitRecovery } from './indemnity'
import type { Claim } from './types'

export function PaymentModal({
  claim,
  owed,
  fixed = null,
  onClose,
}: {
  claim: Claim
  owed: number
  /** The one amount both directors allowed (0148). */
  fixed?: number | null
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const record = useRecordPayment()
  const [amount, setAmount] = useState(fixed === null ? '' : amountToPlain(fixed))
  const [paidAt, setPaidAt] = useState(todayIso())
  const [reference, setReference] = useState('')
  const [error, setError] = useState<string | null>(null)
  const { data: due, isLoading: finding } = useClaimPayee(claim.id, paidAt)
  const [toHolder, setToHolder] = useState(false)
  const [why, setWhy] = useState('')
  const past = !!due?.payee_id && toHolder

  const money = (v: number) => `${formatAmount(v, i18n.language)} ${claim.currency_code}`
  const value = Number(amount || 0)
  const tooMuch = value > owed
  const stopped = !!due?.payee_id && !toHolder && due.blocked
  const ready = value > 0 && !tooMuch && paidAt !== '' && !finding && !stopped && (!past || why.trim() !== '')
  const half = Math.round(owed * 50) / 100
  const preset = value === owed ? 'whole' : value === half ? 'half' : null

  return (
    <Modal beside size="form"
      open
      icon={<Banknote />}
      title={t('claims.actions.recordPayment')}
      description={t('claims.money.paymentHint')}
      unsaved={amount !== '' || reference !== ''}
      onClose={onClose}
      status={ready ? undefined : value > 0 ? undefined : t('claims.money.paymentRequiredHint')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            disabled={!ready}
            loading={record.isPending}
            onClick={() =>
              record
                .mutateAsync({ claim_id: claim.id, amount: value, paid_at: paidAt, reference: reference.trim() || null, payee_id: !due?.payee_id ? null : toHolder ? due.holder_id : due.payee_id, payee_reason: past ? why.trim() : null })
                .then(onClose)
                .catch((e: unknown) => {
                  const k = claimErrorKey(e)
                  setError(k ? t(k) : t('common.somethingWentWrong'))
                })
            }
          >
            {value > 0 ? t('claims.money.doPay', { amount: money(value) }) : t('claims.actions.recordPayment')}
          </Button>
        </>
      }
    >
      {error && <Callout tone="neg" title={error} />}
      <FieldGroup label={t('claims.fields.amount')}>
        {fixed === null && <Chips
          label={t('claims.fields.amount')}
          value={preset}
          options={[
            { key: 'whole', label: t('claims.money.whole', { amount: money(owed) }) },
            { key: 'half', label: t('claims.money.half', { amount: money(half) }) },
          ]}
          onChange={(k) => setAmount(amountToPlain(k === 'whole' ? owed : half))}
        />}
        <Field error={tooMuch ? t('claims.money.tooMuch', { amount: money(owed) }) : undefined}>
          <AmountInput
            large
            disabled={fixed !== null}
            value={amount}
            onChange={setAmount}
            invalid={tooMuch}
            suffix={claim.currency_code}
            aria-label={t('claims.fields.amount')}
          />
        </Field>
      </FieldGroup>
      <div className="form-row">
        <Field label={t('claims.fields.paidAt')}>
          <DateInput value={paidAt} max={todayIso()} onChange={setPaidAt} />
        </Field>
        <Field label={t('claims.fields.reference')}>
          <Input value={reference} onChange={(e) => setReference(e.target.value)} />
        </Field>
      </div>
      {due?.payee_id ? (
        <FieldGroup label={t('claims.payee.column')}>
          <ChoiceCards
            label={t('claims.payee.column')}
            value={toHolder ? 'holder' : 'bank'}
            onChange={(k) => setToHolder(k === 'holder')}
            columns={2}
            options={[
              {
                key: 'bank',
                icon: <Landmark />,
                title: due.payee_name ?? '',
                description: t('claims.payee.bankHint', { reference: due.reference ?? '' }),
              },
              { key: 'holder', icon: <Building2 />, title: due.holder_name, description: t('claims.payee.holderHint') },
            ]}
          />
        </FieldGroup>
      ) : (
        due && <p className="text-small text-slate-600">{t('claims.payee.to', { name: due.holder_name })}</p>
      )}
      {stopped && <Callout tone="neg" title={t('claims.payee.blocked')} />}
      {past && (
        <Field label={t('claims.payee.reason')}>
          <Textarea rows={2} maxLength={1000} value={why} onChange={(e) => setWhy(e.target.value)} />
        </Field>
      )}
    </Modal>
  )
}

export function RecoveryModal({
  claim,
  paid,
  claimable,
  costsOpen = 0,
  onClose,
}: {
  claim: Pick<Claim, 'id' | 'currency_code'>
  /** Indemnity paid so far and the claimable debt: the two sides' loss. */
  paid: number
  claimable: number
  /** Collection costs already paid and not yet covered by a recovery (0142). */
  costsOpen?: number
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const record = useRecordRecovery()
  const [gross, setGross] = useState('')
  const [costs, setCosts] = useState(costsOpen > 0 ? String(costsOpen) : '')
  const [receivedAt, setReceivedAt] = useState(todayIso())
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)

  const money = (v: number) => `${formatAmount(v, i18n.language)} ${claim.currency_code}`
  const g = Number(gross || 0)
  const c = Number(costs || 0)
  const costsTooMuch = g > 0 && c > g
  const ready = g > 0 && !costsTooMuch && receivedAt !== ''
  const split = splitRecovery({
    gross: costsTooMuch ? 0 : g,
    costs: costsTooMuch ? 0 : c,
    indemnityPaid: paid,
    claimableAmount: claimable,
  })
  const share = split.net > 0 ? (split.insurerShare / split.net) * 100 : 0

  return (
    <Modal beside size="form"
      open
      icon={<HandCoins />}
      title={t('claims.actions.recordRecovery')}
      description={t('claims.money.splitRule')}
      unsaved={gross !== '' || note !== ''}
      onClose={onClose}
      status={g > 0 ? undefined : t('claims.money.recoveryRequiredHint')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            disabled={!ready}
            loading={record.isPending}
            onClick={() =>
              record
                .mutateAsync({
                  claim_id: claim.id,
                  gross_amount: g,
                  recovery_costs: c,
                  received_at: receivedAt,
                  note: note.trim() || null,
                })
                .then(onClose)
                .catch((e: unknown) => {
                  const k = claimErrorKey(e)
                  setError(k ? t(k) : t('common.somethingWentWrong'))
                })
            }
          >
            {g > 0 ? t('claims.money.doRecover', { amount: money(g) }) : t('claims.actions.recordRecovery')}
          </Button>
        </>
      }
    >
      {error && <Callout tone="neg" title={error} />}
      <Field label={t('claims.fields.gross')}>
        <AmountInput large value={gross} onChange={setGross} suffix={claim.currency_code} />
      </Field>
      <div className="form-row">
        <Field
          label={t('claims.fields.recoveryCosts')}
          error={costsTooMuch ? t('claims.money.costsTooMuch') : undefined}
          hint={costsOpen > 0 ? t('collection.costs.open', { amount: money(costsOpen) }) : undefined}
        >
          <AmountInput value={costs} onChange={setCosts} invalid={costsTooMuch} suffix={claim.currency_code} />
        </Field>
        <Field label={t('claims.fields.receivedAt')}>
          <DateInput value={receivedAt} max={todayIso()} onChange={setReceivedAt} />
        </Field>
      </div>

      {/* Always drawn, so typing moves nothing. */}
      <div className="rounded-xl bg-slate-50 p-4" data-recovery-split>
        <p className="flex flex-wrap justify-between gap-x-4 text-small">
          <span className="font-medium text-slate-700">{t('claims.money.split')}</span>
          <span className="text-slate-600">{t('claims.money.splitNet', { amount: money(split.net) })}</span>
        </p>
        <span aria-hidden className="mt-2 flex h-2 overflow-hidden rounded-full bg-slate-200">
          <span className="bg-accent-600" style={{ width: `${share}%` }} />
          <span className="bg-sky-300" style={{ width: `${split.net > 0 ? 100 - share : 0}%` }} />
        </span>
        <dl className="mt-3 grid grid-cols-2 gap-4 text-small">
          <div className="min-w-0">
            <dt className="text-caption text-slate-600">{t('claims.fields.insurerShare')}</dt>
            <dd className="font-semibold wrap-anywhere tabular-nums">{money(split.insurerShare)}</dd>
          </div>
          <div className="min-w-0 text-right">
            <dt className="text-caption text-slate-600">{t('claims.fields.policyholderShare')}</dt>
            <dd className="font-semibold wrap-anywhere tabular-nums">{money(split.policyholderShare)}</dd>
          </div>
        </dl>
      </div>

      <Field label={t('claims.fields.note')}>
        <Input value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </Modal>
  )
}
