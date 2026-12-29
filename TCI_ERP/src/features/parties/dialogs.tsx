/** The writes about beneficiaries and brokers, each one function of the
 * database; a refusal stays in the dialog, in words. */

import { Building2, Handshake, Landmark, Undo2, Users, WalletCards, X } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  AmountInput,
  ChoiceCards,
  DateInput,
  Field,
  FieldGroup,
  Input,
  Textarea,
  WriteDialog,
} from '../../components/ui'
import { todayIso } from '../../components/ui/dateEntry'
import { formatAmount } from '../../lib/format'
import { useEntities } from '../entities/api'
import { EntityPicker } from '../entities/EntityPicker'
import { useAddPayee, useEndPayee, usePayBroker, useReverseBrokerPayment, useSetBroker } from './api'
import { MAX_COMMISSION_PCT, validCommission } from './model'
import type { Broker, BrokerAccount, BrokerPayment, Payee } from './model'

export function AddPayeeDialog({
  policy,
  onClose,
}: {
  policy: { id: string; policy_number: string; entity_id: string; inception_date: string }
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { data: companies } = useEntities()
  const add = useAddPayee()
  const [bank, setBank] = useState<string | null>(null)
  const [scope, setScope] = useState<'all' | 'some'>('all')
  const [buyers, setBuyers] = useState<string[]>([])
  const [reference, setReference] = useState('')
  const [signedOn, setSignedOn] = useState('')
  const [validFrom, setValidFrom] = useState(
    policy.inception_date > todayIso() ? policy.inception_date : todayIso(),
  )
  const [note, setNote] = useState('')
  const nameOf = (id: string) => companies?.find((c) => c.id === id)?.name ?? ''
  return (
    <WriteDialog
      icon={<Landmark />}
      title={t('parties.payee.add')}
      description={policy.policy_number}
      submit={t('parties.payee.submit')}
      ready={!!bank && !!reference.trim() && validFrom !== '' && (scope === 'all' || buyers.length > 0)}
      unsaved={bank !== null || reference !== '' || note !== '' || buyers.length > 0}
      write={() =>
        add.mutateAsync({
          policyId: policy.id,
          entityId: bank ?? '',
          buyers: scope === 'all' ? [] : buyers,
          reference: reference.trim(),
          validFrom,
          signedOn,
          note: note.trim(),
        })
      }
      onClose={onClose}
    >
      <Field label={t('parties.payee.who')} hint={t('parties.payee.whoHint')} className="form-wide">
        <EntityPicker value={bank} onChange={setBank} exclude={[policy.entity_id]} allowRequest />
      </Field>
      <FieldGroup label={t('parties.payee.scope')}>
        <ChoiceCards
          label={t('parties.payee.scope')}
          value={scope}
          onChange={setScope}
          columns={2}
          options={[
            { key: 'all', icon: <Building2 />, title: t('parties.payee.all'), description: t('parties.payee.allHint') },
            { key: 'some', icon: <Users />, title: t('parties.payee.some'), description: t('parties.payee.someHint') },
          ]}
        />
      </FieldGroup>
      {scope === 'some' && (
        <FieldGroup label={t('parties.payee.buyers')}>
          {buyers.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {buyers.map((id) => (
                <li key={id} className="inline-flex min-h-8 max-w-full items-center gap-1 rounded-full bg-accent-50 ps-3 pe-1 text-small text-slate-800">
                  <span className="min-w-0 wrap-anywhere">{nameOf(id)}</span>
                  <button
                    type="button"
                    aria-label={t('parties.payee.removeBuyer', { name: nameOf(id) })}
                    onClick={() => setBuyers(buyers.filter((b) => b !== id))}
                    className="inline-flex size-7 shrink-0 items-center justify-center rounded-full text-slate-600 hover:bg-white focus-visible:outline-2 focus-visible:outline-accent-500"
                  >
                    <X className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <EntityPicker
            key={buyers.length}
            value={null}
            exclude={[...buyers, policy.entity_id, ...(bank ? [bank] : [])]}
            placeholder={t('parties.payee.addBuyer')}
            aria-label={t('parties.payee.addBuyer')}
            onChange={(id) => id && setBuyers([...buyers, id])}
          />
        </FieldGroup>
      )}
      <div className="form-row">
        <Field label={t('parties.payee.reference')}>
          <Input maxLength={200} value={reference} onChange={(e) => setReference(e.target.value)} />
        </Field>
        <Field label={t('parties.payee.signedOn')}>
          <DateInput value={signedOn} max={todayIso()} onChange={setSignedOn} />
        </Field>
        <Field label={t('parties.validFrom')}>
          <DateInput value={validFrom} onChange={setValidFrom} />
        </Field>
      </div>
      <Field label={t('parties.note')}>
        <Textarea rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </WriteDialog>
  )
}

export function EndPayeeDialog({ payee, onClose }: { payee: Payee; onClose: () => void }) {
  const { t } = useTranslation()
  const end = useEndPayee()
  const [day, setDay] = useState(todayIso())
  const [reason, setReason] = useState('')
  return (
    <WriteDialog
      icon={<Landmark />}
      title={t('parties.payee.end')}
      description={payee.name}
      submit={t('parties.payee.endSubmit')}
      danger
      ready={day !== '' && !!reason.trim()}
      unsaved={reason !== ''}
      write={() => end.mutateAsync({ id: payee.id, endedOn: day, reason: reason.trim() })}
      onClose={onClose}
    >
      <p className="text-small text-slate-600">{t('parties.payee.endHint')}</p>
      <Field label={t('parties.lastDay')}>
        <DateInput value={day} onChange={setDay} />
      </Field>
      <Field label={t('parties.reason')}>
        <Textarea rows={2} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </WriteDialog>
  )
}

/** Names, changes or removes the broker of a policy or a submission. */
export function BrokerDialog({
  target,
  current,
  remove = false,
  premiumReceived = false,
  onClose,
}: {
  target: { policyId: string } | { requestId: string }
  current: Broker | null
  remove?: boolean
  /** Commission was earned already, so a change needs its first day. */
  premiumReceived?: boolean
  onClose: () => void
}) {
  const { t } = useTranslation()
  const write = useSetBroker()
  const [broker, setBroker] = useState<string | null>(current?.entity_id ?? null)
  const [pct, setPct] = useState(current ? String(current.commission_pct) : '')
  const [agreement, setAgreement] = useState(current?.agreement ?? '')
  const [from, setFrom] = useState('')
  const [reason, setReason] = useState('')
  const onPolicy = 'policyId' in target
  const policy = onPolicy ? target.policyId : null
  const request = onPolicy ? null : target.requestId
  const onlyFrom = current !== null && onPolicy
  const needsDay = onlyFrom && premiumReceived
  const wrongPct = pct !== '' && !validCommission(pct)
  const changed =
    broker !== (current?.entity_id ?? null) ||
    pct !== (current ? String(current.commission_pct) : '') ||
    agreement !== (current?.agreement ?? '')
  return (
    <WriteDialog
      icon={<Handshake />}
      title={t(remove ? 'parties.broker.remove' : current ? 'parties.broker.changeTitle' : 'parties.broker.add')}
      description={remove ? current?.name : t('parties.broker.hint')}
      submit={t(remove ? 'parties.broker.removeSubmit' : 'parties.broker.submit')}
      danger={remove}
      ready={(!needsDay || from !== '') && (remove || (!!broker && validCommission(pct) && changed))}
      unsaved={remove ? reason !== '' : changed}
      write={() =>
        write.mutateAsync({
          policyId: policy,
          requestId: request,
          entityId: remove ? null : broker,
          commissionPct: remove ? null : Number(pct),
          agreement: agreement.trim(),
          from,
          reason: reason.trim(),
        })
      }
      onClose={onClose}
    >
      {!remove && (
        <>
          <Field label={t('parties.broker.who')} className="form-wide">
            <EntityPicker value={broker} onChange={setBroker} allowRequest />
          </Field>
          <div className="form-row">
            <Field
              label={t('parties.broker.commission')}
              error={wrongPct ? t('parties.errors.brokerCommission') : undefined}
              hint={t('parties.broker.commissionHint', { max: MAX_COMMISSION_PCT })}
            >
              <AmountInput value={pct} onChange={setPct} decimals={3} suffix="%" invalid={wrongPct} />
            </Field>
            <Field label={t('parties.broker.agreement')}>
              <Input maxLength={200} value={agreement} onChange={(e) => setAgreement(e.target.value)} />
            </Field>
          </div>
        </>
      )}
      {onlyFrom && (
        <Field label={t('parties.broker.from')} hint={t('parties.broker.fromHint')} className="form-wide">
          <DateInput value={from} onChange={setFrom} />
        </Field>
      )}
      {current && (
        <Field label={t('parties.reason')}>
          <Textarea rows={2} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      )}
    </WriteDialog>
  )
}

export function PayBrokerDialog({ account: a, onClose }: { account: BrokerAccount; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const pay = usePayBroker()
  const [amount, setAmount] = useState(String(a.balance))
  const [paidOn, setPaidOn] = useState(todayIso())
  const [reference, setReference] = useState('')
  const [note, setNote] = useState('')
  const value = Number(amount || 0)
  const most = `${formatAmount(a.balance, locale, 2)} ${a.currency_code}`
  const tooMuch = value > a.balance
  return (
    <WriteDialog
      icon={<WalletCards />}
      title={t('parties.pay.title')}
      description={a.broker_name}
      submit={t('parties.pay.submit')}
      ready={value > 0 && !tooMuch && paidOn !== '' && !!reference.trim()}
      unsaved={reference !== '' || note !== '' || value !== a.balance}
      write={() =>
        pay.mutateAsync({
          brokerId: a.broker_id,
          currency: a.currency_code,
          amount: value,
          paidOn,
          reference: reference.trim(),
          note: note.trim(),
        })
      }
      onClose={onClose}
    >
      <div className="form-row">
        <Field
          label={t('parties.pay.amount')}
          hint={t('parties.pay.most', { amount: most })}
          error={tooMuch ? t('parties.errors.brokerOverBalance') : undefined}
        >
          <AmountInput value={amount} onChange={setAmount} suffix={a.currency_code} invalid={tooMuch} />
        </Field>
        <Field label={t('parties.pay.paidOn')}>
          <DateInput value={paidOn} max={todayIso()} onChange={setPaidOn} />
        </Field>
        <Field label={t('parties.pay.reference')}>
          <Input maxLength={200} value={reference} onChange={(e) => setReference(e.target.value)} />
        </Field>
      </div>
      <Field label={t('parties.note')}>
        <Textarea rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </WriteDialog>
  )
}

export function ReverseBrokerPaymentDialog({ payment: p, onClose }: { payment: BrokerPayment; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const reverse = useReverseBrokerPayment()
  const [note, setNote] = useState('')
  return (
    <WriteDialog
      icon={<Undo2 />}
      title={t('parties.reverse.title')}
      description={`${p.reference} · ${formatAmount(p.amount, i18n.resolvedLanguage ?? 'en', 2)} ${p.currency_code}`}
      submit={t('parties.reverse.submit')}
      danger
      ready={!!note.trim()}
      unsaved={note !== ''}
      write={() => reverse.mutateAsync({ id: p.id, note: note.trim() })}
      onClose={onClose}
    >
      <p className="text-small text-slate-600">{t('parties.reverse.hint')}</p>
      <Field label={t('parties.reason')}>
        <Textarea rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </WriteDialog>
  )
}
