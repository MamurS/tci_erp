/** The package of a submission changed while it has not reached underwriting. */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ListChecks } from 'lucide-react'

import { Button, Modal } from '../../components/ui'
import { amountToPlain } from '../../components/ui/amount'
import { refusalOr } from '../../lib/optimistic'
import { useSaveRequestPackage } from './api'
import { PackageEditor } from './PackageEditor'
import { usePackageGap } from './usePackageGap'
import { emptyRow, hasChanges, packageChanges } from './packageRows'
import type { InsuranceRequestWithRefs, RequestBuyerWithRefs } from './types'

export function EditPackageModal({
  request,
  buyers,
  withLimitRequest,
  onClose,
}: {
  request: InsuranceRequestWithRefs
  buyers: readonly RequestBuyerWithRefs[]
  /** Companies whose limit request was already raised in this submission. */
  withLimitRequest: ReadonlySet<string>
  onClose: () => void
}) {
  const { t } = useTranslation()
  const save = useSaveRequestPackage(request.id)
  const [before] = useState(() =>
    buyers.map((b) =>
      emptyRow({
        id: b.id,
        identified: b.entity_id !== null,
        entity_id: b.entity_id,
        proposed_name: b.legal_entities?.name ?? b.proposed_name ?? '',
        amount: amountToPlain(b.requested_amount),
        days: b.requested_payment_terms_days === null ? '' : String(b.requested_payment_terms_days),
      }),
    ),
  )
  const [rows, setRows] = useState(before)
  const [error, setError] = useState<string | null>(null)
  const gap = usePackageGap(rows)
  const changes = packageChanges(before, rows)
  const changed = hasChanges(changes)

  const submit = async () => {
    setError(null)
    try {
      await save.mutateAsync(changes)
      onClose()
    } catch (failure) {
      setError(t(refusalOr(failure, 'common.saveFailed')))
    }
  }

  return (
    <Modal
      icon={<ListChecks />}
      open
      size="xl"
      unsaved={changed}
      onClose={onClose}
      title={t('requests.edit.title', { number: request.request_number })}
      status={gap ?? (changed ? null : t('requests.edit.nothingChanged'))}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button disabled={Boolean(gap) || !changed} loading={save.isPending} onClick={() => void submit()}>
            {t('requests.edit.save')}
          </Button>
        </>
      }
    >
      <PackageEditor
        rows={rows}
        onChange={setRows}
        currency={request.currency_code}
        applicantId={request.entity_id}
        lockedReason={(r) => (r.id && r.entity_id && withLimitRequest.has(r.entity_id) ? t('requests.edit.locked') : null)}
      />
      {error && (
        <p className="mt-4 text-small text-neg-500" role="alert">
          {error}
        </p>
      )}
    </Modal>
  )
}
