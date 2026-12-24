/** Setting the group limit — the ceiling on everything the group may hold.
 *
 * Immutable like every other limit: a new one CLOSES the previous rather than
 * editing it, so what the ceiling was when a decision was taken stays
 * readable. The band authority is checked by tci.set_group_limit against the
 * ULTIMATE PARENT's assessment, and the refusal is mapped, not swallowed.
 */

import { Network } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { AmountInput, Button, DateInput, Field, Input, Modal, Select } from '../../components/ui'
import { amountToPlain, parseAmount } from '../../components/ui/amount'
import { useCurrencies } from '../entities/api'
import { useSetGroupLimit } from './api'
import { groupErrorKey } from './errors'

interface GroupLimitModalProps {
  open: boolean
  onClose: () => void
  ultimateParentId: string
  ultimateParentName: string
  currentAmount?: number | null
  currentCurrency?: string | null
}

export function GroupLimitModal({
  open,
  onClose,
  ultimateParentId,
  ultimateParentName,
  currentAmount,
  currentCurrency,
}: GroupLimitModalProps) {
  const { t } = useTranslation()
  const setLimit = useSetGroupLimit()
  const { data: currencies } = useCurrencies()

  const [amount, setAmount] = useState(currentAmount ? amountToPlain(currentAmount) : '')
  const [currency, setCurrency] = useState(currentCurrency ?? 'UZS')
  const [validFrom, setValidFrom] = useState(new Date().toISOString().slice(0, 10))
  const [comment, setComment] = useState('')
  const [error, setError] = useState<string | null>(null)

  const parsed = parseAmount(amount) ?? Number.NaN
  const valid = Number.isFinite(parsed) && parsed > 0

  const handleSave = async () => {
    setError(null)
    try {
      await setLimit.mutateAsync({
        ultimateParentId,
        maxAmount: parsed,
        currency,
        validFrom,
        comment: comment.trim() || null,
      })
      onClose()
    } catch (e) {
      setError(t(groupErrorKey(e) ?? 'groups.errors.saveFailed'))
    }
  }

  return (
    <Modal
      icon={<Network />}
      open={open}
      onClose={onClose}
      title={currentAmount ? t('groups.actions.changeGroupLimit') : t('groups.actions.setGroupLimit')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            onClick={() => void handleSave()}
            disabled={!valid}
            loading={setLimit.isPending}
            title={valid ? undefined : t('groups.errors.amountRequired')}
          >
            {t('common.save')}
          </Button>
        </>
      }
    >
      <div className="flex min-w-0 flex-col gap-5">
        <p className="text-small text-slate-500">
          {t('groups.limitModalHint', { name: ultimateParentName })}
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('groups.fields.maxAmount')}>
            <AmountInput value={amount} onChange={setAmount} suffix={currency} />
          </Field>
          <Field label={t('groups.fields.currency')}>
            <Select value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {(currencies ?? []).length === 0 && <option value="UZS">UZS</option>}
              {(currencies ?? []).map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label={t('groups.fields.validFrom')}>
          <DateInput value={validFrom} onChange={setValidFrom} />
        </Field>
        <Field label={t('policies.transitionComment')}>
          <Input value={comment} onChange={(e) => setComment(e.target.value)} />
        </Field>
        {error && (
          <p className="text-small text-neg-500" role="alert">
            {error}
          </p>
        )}
      </div>
    </Modal>
  )
}
