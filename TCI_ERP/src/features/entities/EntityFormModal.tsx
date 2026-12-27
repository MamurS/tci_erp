/** Add/edit legal entity modal with dedup-on-entry:
 *  - exact (country, registration number) match -> BLOCKING notice + link;
 *  - pg_trgm name similarity (threshold 0.4, top 5) -> non-blocking
 *    "possible duplicates" suggestions. */

import { FilePlus2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import {
  Button,
  checkEmail,
  checkRequired,
  checkUrl,
  DateInput,
  Field,
  FormSection,
  Input,
  Modal,
  useTouched,
} from '../../components/ui'
import type { ValidationKey } from '../../components/ui'
import { useCreateEntity, useRegNumberMatch, useSimilarEntities, useUpdateEntity } from './api'
import { CountryPicker } from './CountryPicker'
import { IndustryPicker } from './IndustryPicker'
import { countryFromLegalForm } from './legalForm'
import type { EntityInput } from './api'
import { dedupVerdict } from './dedup'
import { registrationNumberHint } from './registrationNumber'
import type { LegalEntity } from './types'

/** The insurer's home market: a new company is Uzbek unless told otherwise. */
const DEFAULT_COUNTRY = 'UZ'

const todayIso = () => new Date().toISOString().slice(0, 10)

interface EntityFormModalProps {
  open: boolean
  onClose: () => void
  initial?: LegalEntity | null
  /** Pre-fills the name of a NEW company (e.g. the proposed name of an
   * unresolved submission buyer). Ignored when editing. */
  initialName?: string
  /** When given, a newly created company is handed back instead of being
   * navigated to - the caller stays where it is (submission buyer
   * resolution). Without it the form keeps its registry behaviour. */
  onCreated?: (entity: LegalEntity) => void
  /** Pre-fills a NEW company from a data request or an official registry
   * record. Ignored when editing. The duplicate checks run on it as usual. */
  prefill?: Partial<
    Pick<
      LegalEntity,
      'name' | 'country_code' | 'registration_number' | 'address' | 'founded_date' | 'legal_form'
    >
  >
}

export function EntityFormModal({
  open,
  onClose,
  initial,
  initialName,
  onCreated,
  prefill,
}: EntityFormModalProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const createEntity = useCreateEntity()
  const updateEntity = useUpdateEntity(initial?.id ?? '')

  const [name, setName] = useState('')
  const [legalForm, setLegalForm] = useState('')
  const [countryCode, setCountryCode] = useState(DEFAULT_COUNTRY)
  // A new company's country follows the legal form in its name (ТОО → KZ,
  // GmbH → DE) until someone picks a country by hand, or a prefill gave one.
  const [countryChosen, setCountryChosen] = useState(false)
  const [industryId, setIndustryId] = useState('')
  const [registrationNumber, setRegistrationNumber] = useState('')
  const [foundedDate, setFoundedDate] = useState('')
  const [address, setAddress] = useState('')
  const [website, setWebsite] = useState('')
  const [contactPerson, setContactPerson] = useState('')
  const [contactEmail, setContactEmail] = useState('')
  const [contactPhone, setContactPhone] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Checked when a field is left (and all at once on save), never while typing.
  const checks = useTouched<'name' | 'website' | 'email'>()
  const resetChecks = checks.reset

  // Compared by value: a caller may build the prefill object on every render,
  // and a refetch in the page behind must not wipe what is being typed.
  const prefillKey = JSON.stringify(initial ? null : (prefill ?? null))

  useEffect(() => {
    if (open) {
      const seed = JSON.parse(prefillKey) as EntityFormModalProps['prefill'] | null
      setName(initial?.name ?? seed?.name ?? initialName ?? '')
      setLegalForm(initial?.legal_form ?? seed?.legal_form ?? '')
      const seedName = initial?.name ?? seed?.name ?? initialName ?? ''
      const given = initial?.country_code ?? seed?.country_code ?? null
      setCountryCode(given ?? countryFromLegalForm(seedName) ?? DEFAULT_COUNTRY)
      setCountryChosen(given !== null)
      setIndustryId(initial?.industry_id ?? '')
      setRegistrationNumber(initial?.registration_number ?? seed?.registration_number ?? '')
      setFoundedDate(initial?.founded_date ?? seed?.founded_date ?? '')
      setAddress(initial?.address ?? seed?.address ?? '')
      setWebsite(initial?.website ?? '')
      setContactPerson(initial?.contact_person ?? '')
      setContactEmail(initial?.contact_email ?? '')
      setContactPhone(initial?.contact_phone ?? '')
      setNotes(initial?.notes ?? '')
      setError(null)
      resetChecks()
    }
  }, [open, initial, initialName, prefillKey, resetChecks])

  const onNameChange = (next: string) => {
    setName(next)
    if (!initial && !countryChosen) setCountryCode(countryFromLegalForm(next) ?? DEFAULT_COUNTRY)
  }

  // Dedup-on-entry (both checks exclude the entity being edited).
  const regMatch = useRegNumberMatch(countryCode, registrationNumber, initial?.id)
  const similar = useSimilarEntities(name, initial?.id)
  const dedup = dedupVerdict(regMatch.data, similar.data)
  const blocked = dedup.blocked

  const problems: Record<'name' | 'website' | 'email', ValidationKey | null> = {
    name: checkRequired(name),
    website: checkUrl(website),
    email: checkEmail(contactEmail),
  }
  const problem = (key: keyof typeof problems) =>
    checks.touched(key) && problems[key] ? t(`ui.validation.${problems[key]}`) : null
  const valid = !Object.values(problems).some(Boolean) && !blocked

  const handleSubmit = async () => {
    if (!valid) {
      checks.all()
      return
    }
    setSaving(true)
    setError(null)
    const input: EntityInput = {
      name: name.trim(),
      legal_form: legalForm.trim() || null,
      country_code: countryCode,
      industry_id: industryId || null,
      registration_number: registrationNumber.trim() || null,
      founded_date: foundedDate || null,
      address: address.trim() || null,
      website: website.trim() || null,
      contact_person: contactPerson.trim() || null,
      contact_email: contactEmail.trim() || null,
      contact_phone: contactPhone.trim() || null,
      notes: notes.trim() || null,
    }
    try {
      if (initial) {
        await updateEntity.mutateAsync(input)
      } else {
        const created = await createEntity.mutateAsync(input)
        if (onCreated) onCreated(created)
        else void navigate(`/entities/${created.id}`)
      }
      onClose()
    } catch {
      setError(t('common.saveFailed'))
    } finally {
      setSaving(false)
    }
  }

  const numberHint = registrationNumberHint(countryCode, registrationNumber)

  return (
    <Modal size="form"
      icon={<FilePlus2 />}
      open={open}
      onClose={onClose}
      title={initial ? t('entities.edit') : t('entities.add')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          {/* The button names the outcome. Only a registration number we
              already hold disables it — the notice above says why. */}
          <Button onClick={() => void handleSubmit()} disabled={blocked} loading={saving}>
            {initial ? t('entities.saveChanges') : t('entities.createAction')}
          </Button>
        </>
      }
    >
      <div className="form-row">
        <FormSection title={t('entities.formSections.identity')}>
          <div className="form-row">
            <Field label={t('buyers.fields.name')} error={problem('name')}>
              <Input
                value={name}
                onChange={(e) => onNameChange(e.target.value)}
                onBlur={checks.blur('name')}
                required
              />
            </Field>
            <Field label={t('buyers.fields.legalForm')}>
              <Input value={legalForm} onChange={(e) => setLegalForm(e.target.value)} />
            </Field>
          </div>

          {/* Non-blocking fuzzy duplicates while typing the name */}
          {!initial && dedup.suggestions.length > 0 && (
            <div className="rounded-md border border-warn-500/30 bg-warn-50 px-3 py-2 text-small">
              <p className="mb-1 font-medium text-warn-500">{t('entities.possibleDuplicates')}</p>
              <ul className="flex flex-col gap-0.5">
                {dedup.suggestions.map((s) => (
                  <li key={s.id}>
                    <Link
                      to={`/entities/${s.id}`}
                      className="text-accent-700 hover:underline"
                      onClick={onClose}
                    >
                      {s.name}
                    </Link>{' '}
                    <span className="text-slate-500">{s.registration_number ?? ''}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="form-row">
            <Field label={t('buyers.fields.country')}>
              <CountryPicker
                value={countryCode || null}
                onChange={(code) => {
                  setCountryCode(code ?? '')
                  setCountryChosen(true)
                }}
              />
            </Field>
            <Field label={t('buyers.fields.industry')}>
              <IndustryPicker
                value={industryId || null}
                onChange={(code) => setIndustryId(code ?? '')}
              />
            </Field>
          </div>

          <Field label={t('buyers.fields.registrationNumber')} hint={numberHint && t(numberHint)}>
            <Input
              value={registrationNumber}
              onChange={(e) => setRegistrationNumber(e.target.value)}
            />
          </Field>

          {/* Blocking exact duplicate on (country, registration number) */}
          {blocked && dedup.blockingEntity && (
            <div
              className="rounded-md border border-neg-500/30 bg-neg-50 px-3 py-2 text-small text-neg-500"
              role="alert"
            >
              {t('entities.regExists', { name: dedup.blockingEntity.name })}{' '}
              <Link
                to={`/entities/${dedup.blockingEntity.id}`}
                className="font-medium underline"
                onClick={onClose}
              >
                {t('entities.openEntity')}
              </Link>
            </div>
          )}
        </FormSection>

        <FormSection title={t('entities.formSections.profile')}>
          <div className="form-row">
            <Field label={t('buyers.fields.foundedDate')}>
              <DateInput value={foundedDate} onChange={setFoundedDate} max={todayIso()} />
            </Field>
            <Field label={t('buyers.fields.website')} error={problem('website')}>
              <Input
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                onBlur={checks.blur('website')}
                placeholder="https://"
              />
            </Field>
          </div>
          <Field className="form-wide" label={t('policyholders.fields.address')}>
            <Input value={address} onChange={(e) => setAddress(e.target.value)} />
          </Field>
        </FormSection>

        <FormSection title={t('entities.formSections.contact')}>
          <div className="form-row">
            <Field label={t('policyholders.fields.contactPerson')}>
              <Input value={contactPerson} onChange={(e) => setContactPerson(e.target.value)} />
            </Field>
            <Field label={t('policyholders.fields.contactPhone')}>
              <Input value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} />
            </Field>
          </div>
          <div className="form-row">
            <Field label={t('policyholders.fields.contactEmail')} error={problem('email')}>
              <Input
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                onBlur={checks.blur('email')}
              />
            </Field>
            <Field className="form-wide" label={t('buyers.fields.notes')}>
              <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
          </div>
        </FormSection>
        {error && (
          <p className="text-small text-neg-500" role="alert">
            {error}
          </p>
        )}
      </div>
    </Modal>
  )
}
