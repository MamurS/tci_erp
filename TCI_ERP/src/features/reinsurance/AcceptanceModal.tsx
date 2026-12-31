/** «Особый акцепт»: the reinsurers agreed to one buyer beyond the treaty —
 * above its capacity, in an excluded country or on longer terms. */

import { Handshake } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  AmountInput,
  Button,
  Callout,
  DateInput,
  Field,
  Input,
  Modal,
  Select,
  Textarea,
} from '../../components/ui'
import { parseAmount } from '../../components/ui/amount'
import { todayIso } from '../../components/ui/dateEntry'
import { formatPeriod } from '../../lib/format'
import { refusalOr } from '../../lib/optimistic'
import { useCurrencies } from '../entities/api'
import { EntityPicker } from '../entities/EntityPicker'
import { useAddAcceptance, useTreaties } from './api'
import { sortTreaties } from './model'

export function AcceptanceModal({
  treatyId,
  entityId,
  entityName,
  onClose,
}: {
  /** Fixed on a treaty's own page. */
  treatyId?: string
  /** Fixed when asked from a buyer's row. */
  entityId?: string
  entityName?: string
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const add = useAddAcceptance()
  const { data } = useTreaties()
  const { data: currencies } = useCurrencies()
  const open = sortTreaties(data ?? []).filter(
    (r) => r.state === 'active' && r.kind !== 'stop_loss',
  )
  const [picked, setPicked] = useState(treatyId ?? '')
  const treaty = open.find((r) => r.id === picked) ?? open[0]
  const [buyer, setBuyer] = useState<string | null>(entityId ?? null)
  const [amount, setAmount] = useState('')
  const [currency, setCurrency] = useState<string | null>(null)
  const [from, setFrom] = useState(todayIso())
  const [to, setTo] = useState<string | null>(null)
  const [reference, setReference] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const ccy = currency ?? treaty?.currency_code ?? 'USD'
  const until = to ?? treaty?.period_to ?? ''
  const value = parseAmount(amount)
  const ready = Boolean(
    treaty && buyer && value && value > 0 && from && until && until >= from && reference.trim(),
  )

  const send = async () => {
    if (!treaty || !buyer || !value) return
    setError(null)
    try {
      await add.mutateAsync({
        treatyId: treaty.id,
        entityId: buyer,
        amount: value,
        currency: ccy,
        from,
        to: until,
        reference: reference.trim(),
        note: note.trim(),
      })
      onClose()
    } catch (failure) {
      setError(refusalOr(failure, 'common.saveFailed'))
    }
  }

  return (
    <Modal
      beside
      open
      size="form"
      icon={<Handshake />}
      title={t('reinsurance.acceptance.title')}
      description={entityName ?? t('reinsurance.acceptance.hint')}
      unsaved={amount !== '' || reference !== ''}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button onClick={() => void send()} loading={add.isPending} disabled={!ready}>
            {t('reinsurance.acceptance.save')}
          </Button>
        </>
      }
    >
      {error && <Callout tone="neg" title={t(error)} />}
      {!entityId && (
        <Field label={t('reinsurance.columns.buyer')}>
          <EntityPicker value={buyer} onChange={setBuyer} />
        </Field>
      )}
      {!treatyId && (
        <Field label={t('reinsurance.columns.treaty')}>
          <Select value={treaty?.id ?? ''} onChange={(e) => setPicked(e.target.value)}>
            {open.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} · {formatPeriod(r.period_from, r.period_to, i18n.language)}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <Field label={t('reinsurance.acceptance.amount')}>
        <AmountInput value={amount} onChange={setAmount} decimals={0} />
      </Field>
      <Field label={t('policies.fields.currency')}>
        <Select value={ccy} onChange={(e) => setCurrency(e.target.value)}>
          {(currencies ?? [{ code: ccy }]).map((c) => (
            <option key={c.code} value={c.code}>
              {c.code}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t('reinsurance.acceptance.from')}>
        <DateInput value={from} onChange={setFrom} />
      </Field>
      <Field label={t('reinsurance.acceptance.to')}>
        <DateInput value={until} onChange={setTo} min={from} />
      </Field>
      <Field
        label={t('reinsurance.acceptance.reference')}
        hint={t('reinsurance.acceptance.referenceHint')}
      >
        <Input value={reference} onChange={(e) => setReference(e.target.value)} maxLength={200} />
      </Field>
      <Field label={t('reinsurance.acceptance.note')}>
        <Textarea
          rows={2}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={1000}
        />
      </Field>
    </Modal>
  )
}
