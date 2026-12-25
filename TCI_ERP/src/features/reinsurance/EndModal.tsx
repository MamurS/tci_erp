/** Ends a treaty (from a day), discards a draft, or closes a special
 * acceptance — each with the reason that stays in the record. */

import { Ban } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button, Callout, DateInput, Field, Modal, Textarea } from '../../components/ui'
import { todayIso } from '../../components/ui/dateEntry'
import { refusalOr } from '../../lib/optimistic'
import { useEndAcceptance, useEndTreaty } from './api'
import type { Acceptance, Treaty } from './model'

type Target =
  { kind: 'discard' | 'terminate'; treaty: Treaty } | { kind: 'acceptance'; acceptance: Acceptance }

export function EndModal({ target, onClose }: { target: Target; onClose: () => void }) {
  const { t } = useTranslation()
  const endTreaty = useEndTreaty()
  const endAcceptance = useEndAcceptance()
  const [on, setOn] = useState(todayIso())
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const send = async () => {
    setError(null)
    try {
      if (target.kind === 'acceptance')
        await endAcceptance.mutateAsync({ id: target.acceptance.id, reason: reason.trim() })
      else
        await endTreaty.mutateAsync({
          id: target.treaty.id,
          on: target.kind === 'terminate' ? on : null,
          reason: reason.trim(),
        })
      onClose()
    } catch (failure) {
      setError(refusalOr(failure, 'common.saveFailed'))
    }
  }
  return (
    <Modal
      open
      tone="danger"
      icon={<Ban />}
      title={t(`reinsurance.end.${target.kind}.title`)}
      description={
        target.kind === 'acceptance' ? target.acceptance.entity_name : target.treaty.name
      }
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="danger"
            onClick={() => void send()}
            loading={endTreaty.isPending || endAcceptance.isPending}
            disabled={!reason.trim() || !on}
          >
            {t(`reinsurance.end.${target.kind}.confirm`)}
          </Button>
        </>
      }
    >
      {error && <Callout tone="neg" title={t(error)} />}
      <p className="text-small text-slate-600">{t(`reinsurance.end.${target.kind}.hint`)}</p>
      {target.kind === 'terminate' && (
        <Field label={t('reinsurance.end.lastDay')}>
          <DateInput
            value={on}
            onChange={setOn}
            min={target.treaty.period_from}
            max={target.treaty.period_to}
          />
        </Field>
      )}
      <Field label={t('reinsurance.end.reason')}>
        <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </Modal>
  )
}
