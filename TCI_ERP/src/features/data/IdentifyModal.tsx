/**
 * Which company is this? One dialog for a name that came without one — a
 * buyer of a submission, a buyer a policyholder proposed: our registry first,
 * then the official ones, then by hand. The answer closes the item.
 */

import { useState } from 'react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Ban, Building2, ScanSearch } from 'lucide-react'

import { Button, Callout, Field, Modal, Textarea } from '../../components/ui'
import type { RegistryRecord } from '../../lib/analytics'
import { refusalOr } from '../../lib/optimistic'
import { EntityFormModal } from '../entities/EntityFormModal'
import { LinkExistingPanel } from './LinkExistingPanel'
import { RegistryPanel } from './RegistryPanel'

export function IdentifyModal({
  name,
  country,
  registrationNumber = null,
  from,
  stepper,
  onIdentify,
  onReject,
  onClose,
}: {
  name: string
  country: string | null
  registrationNumber?: string | null
  /** Who named it, where, and what waits for the answer. */
  from: ReactNode
  stepper?: ReactNode
  onIdentify: (entityId: string) => Promise<unknown>
  /** Only where a refusal exists: a buyer the policyholder proposed. */
  onReject?: (reason: string) => Promise<unknown>
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [creating, setCreating] = useState<RegistryRecord | 'manual' | null>(null)
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const run = async (work: () => Promise<unknown>) => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await work()
      onClose()
    } catch (failure) {
      setError(t(refusalOr(failure, 'limits.proposals.failed')))
      setRejecting(false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Modal
        icon={<ScanSearch />}
        open
        size="xl"
        onClose={onClose}
        title={name || t('limits.proposals.resolveTitle')}
        description={t('data.identify.hint')}
        footer={
          <>
            <Button variant="secondary" onClick={onClose}>
              {t('common.close')}
            </Button>
            {onReject && (
              <Button variant="dangerOutline" disabled={busy} onClick={() => setRejecting(true)}>
                {t('limits.proposals.reject')}
              </Button>
            )}
            <Button variant="secondary" disabled={busy} onClick={() => setCreating('manual')}>
              <Building2 />
              {t('data.actions.createManually')}
            </Button>
          </>
        }
      >
        <div className="flex min-w-0 flex-col gap-4" data-identify>
          {stepper}
          <div className="rounded-lg bg-slate-50 px-4 py-3 text-small text-slate-700">{from}</div>
          {error && <Callout tone="neg" title={error} />}
          <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
            <LinkExistingPanel
              initialQuery={name}
              registrationNumber={registrationNumber}
              busy={busy}
              onLink={(id) => void run(() => onIdentify(id))}
            />
            <RegistryPanel initialQuery={name} country={country} onUse={setCreating} />
          </div>
        </div>
      </Modal>

      <EntityFormModal
        open={creating !== null}
        onClose={() => setCreating(null)}
        prefill={
          creating === null || creating === 'manual'
            ? { name, country_code: country ?? undefined, registration_number: registrationNumber }
            : {
                name: creating.name,
                country_code: creating.country_code ?? country ?? undefined,
                registration_number: creating.registration_number ?? registrationNumber,
                address: creating.address,
                founded_date: creating.founded_date,
                legal_form: creating.legal_form,
              }
        }
        onCreated={(entity) => {
          setCreating(null)
          void run(() => onIdentify(entity.id))
        }}
      />

      {onReject && (
        <Modal
          icon={<Ban />}
          tone="danger"
          open={rejecting}
          onClose={() => setRejecting(false)}
          title={t('data.identify.rejectTitle', { name })}
          footer={
            <>
              <Button variant="secondary" onClick={() => setRejecting(false)}>
                {t('common.cancel')}
              </Button>
              <Button variant="danger" disabled={!reason.trim()} loading={busy} onClick={() => void run(() => onReject(reason.trim()))}>
                {t('limits.proposals.reject')}
              </Button>
            </>
          }
        >
          <Field label={t('data.fields.reason')}>
            <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        </Modal>
      )}
    </>
  )
}
