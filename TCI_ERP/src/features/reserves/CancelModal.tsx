import { Undo2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button, Callout, Field, Modal, Textarea } from '../../components/ui'
import { refusalOr } from '../../lib/optimistic'
import { useCancelValuation } from './api'
import type { Valuation } from './model'

export function CancelModal({ valuation, onClose }: { valuation: Valuation; onClose: () => void }) {
  const { t } = useTranslation()
  const cancel = useCancelValuation()
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const send = async () => {
    setError(null)
    try {
      await cancel.mutateAsync({ id: valuation.id, reason: reason.trim() })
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
      title={t('reserves.cancel.title')}
      description={valuation.valuation_number}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="danger" onClick={() => void send()} loading={cancel.isPending} disabled={!reason.trim()}>
            {t('reserves.actions.cancel')}
          </Button>
        </>
      }
    >
      {error && <Callout tone="neg" title={t(error)} />}
      <p className="text-small text-slate-600">{t('reserves.cancel.hint')}</p>
      <Field label={t('reserves.cancel.reason')}>
        <Textarea rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </Modal>
  )
}
