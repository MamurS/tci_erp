/** The registry fields a company lacks, filled where the lack was noticed:
 * by hand or from an official register, with the duplicate check of the
 * company form. Statements are entered on their own page. */

import { useState } from 'react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import { Building2 } from 'lucide-react'

import { Button, Callout, Field, Input, LinkButton, Modal, Spinner } from '../../components/ui'
import { refusalOr } from '../../lib/optimistic'
import { useEntity, useRegNumberMatch, useUpdateEntity } from '../entities/api'
import { IndustryPicker } from '../entities/IndustryPicker'
import type { LegalEntity } from '../entities/types'
import { useCountryName } from '../portfolio/useCountryName'
import { registrationNumberHint } from '../entities/registrationNumber'
import { RegistryPanel } from './RegistryPanel'

export function CompanyDataModal(props: { entityId: string; statements?: boolean; stepper?: ReactNode; onClose: () => void }) {
  const { t } = useTranslation()
  const { data: entity } = useEntity(props.entityId)
  if (entity) return <CompanyForm key={entity.id} entity={entity} {...props} />
  return (
    <Modal open size="lg" title={t('data.complete.title')} onClose={props.onClose}>
      <Spinner />
    </Modal>
  )
}

function CompanyForm({
  entity,
  statements = false,
  stepper,
  onClose,
}: {
  entity: LegalEntity
  /** Statements are missing too. */
  statements?: boolean
  stepper?: ReactNode
  onClose: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const countryName = useCountryName()
  const update = useUpdateEntity(entity.id)
  const [number, setNumber] = useState(entity.registration_number ?? '')
  const [address, setAddress] = useState(entity.address ?? '')
  const [industry, setIndustry] = useState(entity.industry_id)
  const [error, setError] = useState<string | null>(null)
  const held = useRegNumberMatch(entity.country_code, number, entity.id).data
  const changed = number.trim() !== (entity.registration_number ?? '') || address.trim() !== (entity.address ?? '') || industry !== entity.industry_id

  const save = async () => {
    setError(null)
    try {
      await update.mutateAsync({
        registration_number: number.trim() || null,
        address: address.trim() || null,
        industry_id: industry,
      })
      for (const key of [['data'], ['limits'], ['limit-requests'], ['agenda', 'tasks']]) void queryClient.invalidateQueries({ queryKey: key })
      onClose()
    } catch (failure) {
      setError(t(refusalOr(failure, 'common.saveFailed')))
    }
  }

  const numberHint = registrationNumberHint(entity.country_code, number)

  return (
    <Modal
      icon={<Building2 />}
      open
      size="xl"
      unsaved={changed}
      onClose={onClose}
      title={entity.name}
      description={`${countryName(entity.country_code)} · ${t('data.complete.title')}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button disabled={!changed || Boolean(held)} loading={update.isPending} onClick={() => void save()}>
            {t('entities.saveChanges')}
          </Button>
        </>
      }
    >
      <div className="flex min-w-0 flex-col gap-4" data-company-data>
        {stepper}
        {statements && (
          <Callout
            tone="warn"
            title={t('data.complete.statements')}
            action={
              <LinkButton size="sm" to={`/entities/${entity.id}/statements/new`}>
                {t('data.request.enterStatement')}
              </LinkButton>
            }
          />
        )}
        {error && <Callout tone="neg" title={error} />}
        <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-4">
            <Field
              label={t('buyers.fields.registrationNumber')}
              hint={numberHint && t(numberHint)}
              error={held ? t('entities.regExists', { name: held.name }) : null}
            >
              <Input value={number} onChange={(e) => setNumber(e.target.value)} />
            </Field>
            <Field label={t('policyholders.fields.address')}>
              <Input value={address} onChange={(e) => setAddress(e.target.value)} />
            </Field>
            <Field label={t('buyers.fields.industry')}>
              <IndustryPicker value={industry} onChange={setIndustry} />
            </Field>
          </div>
          <RegistryPanel
            initialQuery={entity.name}
            country={entity.country_code}
            onUse={(record) => {
              // An official record fills what is empty and corrects the number.
              if (record.registration_number) setNumber(record.registration_number)
              if (record.address) setAddress(record.address)
            }}
          />
        </div>
      </div>
    </Modal>
  )
}
