/** The claims desk's estimate: what the claim will cost and, once something
 * was paid, what will come back. Empty means «as calculated». */

import { Scale } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { AmountInput, Button, Callout, Field, Modal, Textarea } from '../../components/ui'
import { parseAmount } from '../../components/ui/amount'
import { formatAmount } from '../../lib/format'
import { refusalOr } from '../../lib/optimistic'
import type { Claim } from '../claims/types'
import { useSetClaimEstimate } from './api'
import { takesLossEstimate } from './model'
import type { ClaimEstimate } from './model'

export function EstimateModal({
  claim,
  paid,
  latest,
  onClose,
}: {
  claim: Claim
  paid: number
  latest: ClaimEstimate | null
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const onLoss = takesLossEstimate(claim.status)
  const [loss, setLoss] = useState(latest?.loss_amount == null ? '' : String(latest.loss_amount))
  const [recovery, setRecovery] = useState(latest?.recovery_amount == null ? '' : String(latest.recovery_amount))
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const save = useSetClaimEstimate()
  const lossValue = onLoss ? parseAmount(loss) : null
  const recoveryValue = paid > 0 ? parseAmount(recovery) : null
  const claimed = Number(claim.claimed_amount)
  const tooMuch = lossValue !== null && lossValue > claimed
  const recoveryTooMuch = recoveryValue !== null && recoveryValue > claimed
  const same =
    (!onLoss || lossValue === (latest?.loss_amount ?? null)) && (paid <= 0 || recoveryValue === (latest?.recovery_amount ?? null))
  const send = async () => {
    setError(null)
    try {
      await save.mutateAsync({ claimId: claim.id, loss: lossValue, recovery: recoveryValue, reason: reason.trim() })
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
      icon={<Scale />}
      title={t('reserves.claim.editTitle')}
      description={claim.claim_number}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            onClick={() => void send()}
            loading={save.isPending}
            disabled={!reason.trim() || same || tooMuch || recoveryTooMuch}
          >
            {t('reserves.claim.save')}
          </Button>
        </>
      }
    >
      {error && <Callout tone="neg" title={t(error)} />}
      {onLoss && (
        <Field
          label={t('reserves.claim.loss')}
          hint={t('reserves.claim.lossHint', { amount: `${formatAmount(claimed, locale, 2)} ${claim.currency_code}` })}
          error={tooMuch ? t('reserves.errors.amount') : undefined}
        >
          <AmountInput value={loss} onChange={setLoss} suffix={claim.currency_code} invalid={tooMuch} autoFocus />
        </Field>
      )}
      {paid > 0 && (
        <Field
          label={t('reserves.claim.recovery')}
          hint={t('reserves.claim.recoveryHint')}
          error={recoveryTooMuch ? t('reserves.errors.amount') : undefined}
        >
          <AmountInput value={recovery} onChange={setRecovery} suffix={claim.currency_code} invalid={recoveryTooMuch} />
        </Field>
      )}
      <Field label={t('reserves.claim.reason')} hint={t('reserves.claim.reasonHint')}>
        <Textarea rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </Modal>
  )
}
