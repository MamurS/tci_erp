/** A new submission: who asks, in which currency, for which buyers. A buyer
 * not in the registry stays a bare name; the information desk or sales make
 * it a company before underwriting. */

import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { FilePlus2 } from 'lucide-react'

import { Button, Chips, Field, FieldGroup, Modal, Textarea } from '../../components/ui'
import { refusalOr } from '../../lib/optimistic'
import { EntityPicker } from '../entities/EntityPicker'
import { useCreateInsuranceRequest } from './api'
import { PackageEditor } from './PackageEditor'
import { usePackageGap } from './usePackageGap'
import { emptyRow, isBlank, toInput } from './packageRows'
import type { PackageRow } from './packageRows'

/** The currencies a policy may be in. */
const CURRENCIES = ['USD', 'EUR', 'UZS'] as const
type Currency = (typeof CURRENCIES)[number]

export function RequestFormModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  // Mounted while open: every new submission starts clean.
  return open ? <SubmissionForm onClose={onClose} /> : null
}

function SubmissionForm({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const create = useCreateInsuranceRequest()
  const [entityId, setEntityId] = useState<string | null>(null)
  const [currency, setCurrency] = useState<Currency | null>(null)
  const [notes, setNotes] = useState('')
  const [rows, setRows] = useState<PackageRow[]>(() => [emptyRow()])
  const [error, setError] = useState<string | null>(null)

  const packageGap = usePackageGap(rows)
  const gap = !entityId ? t('requests.edit.needApplicant') : !currency ? t('requests.edit.needCurrency') : packageGap

  const save = async () => {
    if (gap || !entityId || !currency) return
    setError(null)
    try {
      const created = await create.mutateAsync({
        entity_id: entityId,
        currency_code: currency,
        notes: notes.trim() || null,
        buyers: rows.filter((r) => !isBlank(r)).map(toInput),
      })
      onClose()
      void navigate(`/requests/${created.id}`)
    } catch (failure) {
      // A deliberate refusal is named — no cover for a sanctioned
      // policyholder or buyer (0085) among them; only the unknown is generic.
      setError(t(refusalOr(failure, 'requests.createFailed')))
    }
  }

  return (
    <Modal
      icon={<FilePlus2 />}
      open
      onClose={onClose}
      size="xl"
      unsaved={Boolean(entityId || notes || rows.some((r) => !isBlank(r)))}
      title={t('requests.actions.create')}
      description={t('requests.edit.createHint')}
      status={gap}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button onClick={() => void save()} disabled={Boolean(gap)} loading={create.isPending}>
            {t('requests.actions.createDraft')}
          </Button>
        </>
      }
    >
      <div className="flex min-w-0 flex-col gap-6">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_auto]">
          <Field label={t('requests.fields.applicant')}>
            <EntityPicker value={entityId} onChange={setEntityId} allowRequest autoFocus />
          </Field>
          <FieldGroup label={t('requests.edit.currency')}>
            <Chips value={currency} onChange={setCurrency} label={t('requests.edit.currency')} options={CURRENCIES.map((c) => ({ key: c, label: c }))} />
          </FieldGroup>
        </div>
        <PackageEditor rows={rows} onChange={setRows} currency={currency} applicantId={entityId} />
        <Field label={t('requests.fields.notes')}>
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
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
