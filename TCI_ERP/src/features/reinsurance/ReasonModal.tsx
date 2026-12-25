/** Cancels an account or reverses a payment: the reason stays in the record. */

import { Undo2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button, Callout, Field, Modal, Textarea } from '../../components/ui'
import { refusalOr } from '../../lib/optimistic'
import { useCancelAccount, useReversePayment } from './api'

export function ReasonModal({
  kind,
  id,
  name,
  onClose,
}: {
  kind: 'cancelAccount' | 'reversePayment'
  id: string
  name: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const cancel = useCancelAccount()
  const reverse = useReversePayment()
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const send = async () => {
    setError(null)
    try {
      await (kind === 'cancelAccount' ? cancel : reverse).mutateAsync({ id, reason: reason.trim() })
      onClose()
    } catch (failure) {
      setError(refusalOr(failure, 'common.saveFailed'))
    }
  }
  return (
    <Modal
      open
      tone="danger"
      icon={<Undo2 />}
      title={t(`reinsurance.${kind}.title`)}
      description={name}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="danger"
            onClick={() => void send()}
            loading={cancel.isPending || reverse.isPending}
            disabled={!reason.trim()}
          >
            {t(`reinsurance.${kind}.confirm`)}
          </Button>
        </>
      }
    >
      {error && <Callout tone="neg" title={t(error)} />}
      <p className="text-small text-slate-600">{t(`reinsurance.${kind}.hint`)}</p>
      <Field label={t('reinsurance.end.reason')}>
        <Textarea
          rows={2}
          maxLength={200}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </Field>
    </Modal>
  )
}
