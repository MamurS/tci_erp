/** A payment on an account: to the reinsurer or from them, as its balance says. */

import { Banknote } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { AmountInput, Button, Callout, DateInput, Field, Input, Modal } from '../../components/ui'
import { parseAmount } from '../../components/ui/amount'
import { todayIso } from '../../components/ui/dateEntry'
import { formatAmount } from '../../lib/format'
import { refusalOr } from '../../lib/optimistic'
import type { Account, AccountShare } from './accounts'
import { useRecordPayment } from './api'

export function PaymentModal({
  account,
  share,
  onClose,
}: {
  account: Account
  share: AccountShare
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const left = Math.abs(share.outstanding)
  const [amount, setAmount] = useState(String(left))
  const [paidOn, setPaidOn] = useState(todayIso())
  const [reference, setReference] = useState('')
  const [error, setError] = useState<string | null>(null)
  const record = useRecordPayment()
  const value = parseAmount(amount)
  const tooMuch = value !== null && value > left
  const send = async () => {
    setError(null)
    try {
      await record.mutateAsync({
        accountId: account.id,
        entityId: share.entity_id,
        amount: value!,
        paidOn,
        reference: reference.trim(),
      })
      onClose()
    } catch (failure) {
      setError(refusalOr(failure, 'common.saveFailed'))
    }
  }
  return (
    <Modal
      open
      size="form"
      icon={<Banknote />}
      title={t(
        share.outstanding > 0 ? 'reinsurance.payment.toThem' : 'reinsurance.payment.fromThem',
      )}
      description={`${share.name} · ${account.account_number}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            onClick={() => void send()}
            loading={record.isPending}
            disabled={!value || value <= 0 || tooMuch || !paidOn || !reference.trim()}
          >
            {t('reinsurance.payment.save')}
          </Button>
        </>
      }
    >
      {error && <Callout tone="neg" title={t(error)} />}
      <Field
        label={t('reinsurance.payment.amount')}
        hint={t('reinsurance.payment.left', {
          amount: `${formatAmount(left, locale, 2)} ${account.currency_code}`,
        })}
        error={tooMuch ? t('reinsurance.errors.paymentExceeds') : undefined}
      >
        <AmountInput
          value={amount}
          onChange={setAmount}
          suffix={account.currency_code}
          invalid={tooMuch}
          autoFocus
        />
      </Field>
      <Field label={t('reinsurance.payment.paidOn')}>
        <DateInput value={paidOn} onChange={setPaidOn} max={todayIso()} />
      </Field>
      <Field
        label={t('reinsurance.payment.reference')}
        hint={t('reinsurance.payment.referenceHint')}
      >
        <Input value={reference} maxLength={200} onChange={(e) => setReference(e.target.value)} />
      </Field>
    </Modal>
  )
}
