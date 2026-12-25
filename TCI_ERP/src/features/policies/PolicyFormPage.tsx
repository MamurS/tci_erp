/**
 * Full-page policy create/edit form: the shared terms form (terms/) beside
 * what the terms mean in money; a renewal is read against the policy it follows.
 * Validation via validation.ts: red = blocking (mirrors DB constraints),
 * amber = advisory (never blocks). Amount inputs are currency-aware.
 */

import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import { Button, Callout, Card, DateInput, Field, Input, PageHeader, SectionTitle, Spinner, Textarea } from '../../components/ui'
import { EntityPicker } from '../entities/EntityPicker'
import { useCreatePolicy, usePolicy, useUpdatePolicy } from './api'
import type { PolicyInput } from './api'
import { Experience } from './renewal/RenewalPanel'
import { yearOfCover } from './renewal/model'
import { TermsFields } from './terms/TermsFields'
import { TermsReading } from './terms/TermsReading'
import { TERM_FIELDS, TERM_NUMBER_KEYS, draftFromTerms, termsColumns } from './terms/model'
import type { TermsDraft } from './terms/model'
import { TariffReading } from '../tariff/TariffReading'
import { validatePolicy } from './validation'
import { refusalOr } from '../../lib/optimistic'
import type { PolicyFormValues } from './validation'

type FormState = TermsDraft & {
  entity_id: string
  policy_number: string
  inception_date: string
  expiry_date: string
  notes: string
}

const EMPTY: FormState = {
  ...draftFromTerms({
    product_structure: 'whole_turnover',
    currency_code: 'UZS',
    declaration_frequency: 'monthly',
    insured_percentage: 85,
    nql_amount: null,
    deductible_each_loss: null,
    aggregate_first_loss: null,
    premium_rate_pct: null,
    minimum_premium: null,
    estimated_annual_turnover: null,
    discretionary_limit: null,
    waiting_period_days: 180,
    max_extension_period_days: 60,
    max_payment_terms_days: 90,
    max_liability_amount: null,
    max_liability_premium_multiple: null,
  }),
  entity_id: '',
  policy_number: '',
  inception_date: '',
  expiry_date: '',
  notes: '',
}

export function PolicyFormPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { id } = useParams()
  const [searchParams] = useSearchParams()
  const isEdit = Boolean(id)

  const { data: existing, isLoading } = usePolicy(id ?? '')
  // A renewal's draft is read against the policy it follows (0103).
  const { data: renewed } = usePolicy(existing?.renewed_from_id ?? '')
  const previous = existing?.renewed_from_id ? (renewed ?? null) : null
  const baseline = useMemo(() => (previous ? draftFromTerms(previous) : null), [previous])
  const createPolicy = useCreatePolicy()
  const updatePolicy = useUpdatePolicy(id ?? '')

  const [form, setForm] = useState<FormState>({
    ...EMPTY,
    entity_id: searchParams.get('entity') ?? searchParams.get('policyholder') ?? '',
  })
  const [submitted, setSubmitted] = useState(false)
  // The i18n key of why the save failed: a deliberate refusal by name (no
  // cover for a sanctioned policyholder, 0085), else the generic one.
  const [saveError, setSaveError] = useState<string | null>(null)

  useEffect(() => {
    if (isEdit && existing) {
      setForm({
        ...draftFromTerms(existing),
        entity_id: existing.entity_id,
        policy_number: existing.policy_number,
        inception_date: existing.inception_date,
        expiry_date: existing.expiry_date,
        notes: existing.notes ?? '',
      })
    }
  }, [isEdit, existing])

  const values: PolicyFormValues = useMemo(
    () => ({
      entity_id: form.entity_id,
      policy_number: form.policy_number,
      status: isEdit ? (existing?.status ?? 'draft') : 'draft',
      inception_date: form.inception_date,
      expiry_date: form.expiry_date,
      ...termsColumns(form),
    }),
    [form, isEdit, existing],
  )
  const validation = useMemo(() => validatePolicy(values), [values])
  const blocked = Object.keys(validation.errors).length > 0

  const set = (patch: Partial<FormState>) => setForm((f) => ({ ...f, ...patch }))

  const message = (field: string): React.ReactNode => {
    const error = submitted && validation.errors[field]
    const warning = validation.warnings[field]
    if (error) {
      return (
        <p className="mt-0.5 text-caption text-neg-500" role="alert">
          {t(`policies.validation.${error}`)}
        </p>
      )
    }
    if (warning) {
      return <p className="mt-0.5 text-caption text-warn-500">{t(`policies.validation.${warning}`)}</p>
    }
    return null
  }

  const handleSave = async () => {
    setSubmitted(true)
    setSaveError(null)
    if (blocked) return
    const input: PolicyInput = {
      entity_id: values.entity_id,
      policy_number: form.policy_number.trim(),
      product_structure: form.product_structure || 'whole_turnover',
      inception_date: form.inception_date,
      expiry_date: form.expiry_date,
      currency_code: form.currency_code,
      insured_percentage: values.insured_percentage as number,
      max_liability_amount: values.max_liability_amount,
      max_liability_premium_multiple: values.max_liability_premium_multiple,
      nql_amount: values.nql_amount as number,
      deductible_each_loss: values.deductible_each_loss,
      aggregate_first_loss: values.aggregate_first_loss,
      premium_rate_pct: values.premium_rate_pct as number,
      minimum_premium: values.minimum_premium as number,
      estimated_annual_turnover: values.estimated_annual_turnover,
      discretionary_limit: values.discretionary_limit as number,
      waiting_period_days: values.waiting_period_days as number,
      max_extension_period_days: values.max_extension_period_days as number,
      max_payment_terms_days: values.max_payment_terms_days as number,
      declaration_frequency: form.declaration_frequency || 'monthly',
      notes: form.notes.trim() || null,
    }
    try {
      if (isEdit && id) {
        await updatePolicy.mutateAsync(input)
        void navigate(`/policies/${id}`)
      } else {
        const created = await createPolicy.mutateAsync(input)
        void navigate(`/policies/${created.id}`)
      }
    } catch (failure) {
      setSaveError(refusalOr(failure, 'common.saveFailed'))
    }
  }

  if (isEdit && isLoading) return <Spinner label={t('common.loading')} />
  // Past the draft the terms change by an endorsement (0102): the database
  // refuses this form, so it is not offered.
  if (isEdit && existing && existing.status !== 'draft') return <Navigate to={`/policies/${id}?tab=endorsements`} replace />

  const saving = createPolicy.isPending || updatePolicy.isPending
  const backTo = isEdit && id ? `/policies/${id}` : '/policies?view=registry'
  const missing = [
    ...TERM_NUMBER_KEYS.filter((k) => validation.errors[k] === 'required').map((k) => t(TERM_FIELDS[k].label)),
    // A draft may be saved without it; it cannot become active without it.
    ...(values.max_liability_amount === null && values.max_liability_premium_multiple === null
      ? [t('policies.terms.maxLiability')]
      : []),
  ]
  const warnings = Object.values(validation.warnings).filter((w) => w !== 'minPremiumAboveExpected').map((w) => t(`policies.validation.${w}`))

  return (
    <div>
      {/* Save and Cancel live once, in the bar pinned to the bottom of the
          window: the form is longer than a screen, and buttons only at its top
          meant scrolling back up after the last field. */}
      <PageHeader
        title={isEdit ? t('policies.editTitle', { number: form.policy_number }) : t('policies.newPolicy')}
        subtitle={
          <Link to={backTo} className="text-accent-700 hover:underline">
            {isEdit ? t('policies.form.backToPolicy') : t('policies.backToList')}
          </Link>
        }
      />

      {previous && (
        <Callout
          tone="info"
          className="mb-5"
          title={t('policies.studio.renewalOf', { number: previous.policy_number })}
        >
          {t('policies.studio.renewalHint')}
        </Callout>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,calc(22rem*var(--ui-text,1)))]">
        <div className="flex min-w-0 flex-col gap-5">
          <TermsFields
            draft={form}
            onChange={set}
            baseline={baseline}
            message={(field) =>
              field === 'max_liability'
                ? message(
                    form.max_liability_basis === 'multiple' && !validation.errors.max_liability_amount
                      ? 'max_liability_premium_multiple'
                      : 'max_liability_amount',
                  )
                : message(field)
            }
            lead={
              <div className="grid items-start gap-4 md:grid-cols-2">
                <Field label={t('policies.fields.policyholder')}>
                  <EntityPicker
                    value={form.entity_id || null}
                    onChange={(entity) => set({ entity_id: entity ?? '' })}
                    disabled={isEdit}
                    invalid={Boolean(submitted && validation.errors.entity_id)}
                    allowRequest
                  />
                  {message('entity_id')}
                </Field>
                <Field label={t('policies.fields.policyNumber')}>
                  <Input value={form.policy_number} onChange={(e) => set({ policy_number: e.target.value })} />
                  {message('policy_number')}
                </Field>
                <Field label={t('policies.fields.inceptionDate')}>
                  <DateInput
                    value={form.inception_date}
                    onChange={(iso) =>
                      // A year of cover follows the start until an end is chosen.
                      set({ inception_date: iso, ...(form.expiry_date || !iso ? {} : { expiry_date: yearOfCover(iso) }) })
                    }
                    invalid={Boolean(submitted && validation.errors.inception_date)}
                  />
                  {message('inception_date')}
                </Field>
                <Field label={t('policies.fields.expiryDate')}>
                  <DateInput
                    value={form.expiry_date}
                    min={form.inception_date || undefined}
                    onChange={(iso) => set({ expiry_date: iso })}
                    invalid={Boolean(submitted && validation.errors.expiry_date)}
                  />
                  {message('expiry_date')}
                </Field>
              </div>
            }
            tail={
              <Field label={t('policies.fields.notes')}>
                <Textarea value={form.notes} onChange={(e) => set({ notes: e.target.value })} rows={2} />
              </Field>
            }
          />
        </div>
        <aside className="min-w-0 xl:sticky xl:top-20 xl:max-h-[calc(100vh-11rem)] xl:overflow-y-auto">
          <Card className="p-5">
            <SectionTitle className="mb-4">{t('policies.studio.reading')}</SectionTitle>
            <TermsReading draft={form} baseline={baseline} warnings={warnings} missing={missing} />
            <div className="mt-5 empty:hidden">
              <TariffReading scope="policy" id={id} draft={form} onChange={set} />
            </div>
            {previous && (
              <div className="mt-5 border-t border-slate-100 pt-4">
                <h3 className="mb-2 text-body font-semibold text-slate-800">{t('policies.studio.previousYear')}</h3>
                <Experience policyId={previous.id} currency={previous.currency_code} />
              </div>
            )}
          </Card>
        </aside>
      </div>

      <div className="sticky bottom-0 z-raised -mx-4 mt-6 -mb-6 flex flex-wrap items-center justify-end gap-x-4 gap-y-2 border-t border-slate-200 bg-white/95 px-4 py-3 shadow-[0_-4px_12px_-6px_rgb(0_36_60/0.12)] backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:-mb-7 lg:px-8">
        {saveError ? (
          <p className="mr-auto text-small text-neg-500" role="alert">
            {t(saveError)}
          </p>
        ) : (
          submitted &&
          blocked && (
            // Why Save is greyed out: the red messages are above, possibly
            // scrolled out of view.
            <p className="mr-auto text-small text-neg-500" role="alert">
              {t('policies.form.fixErrors')}
            </p>
          )
        )}
        <Button variant="secondary" onClick={() => void navigate(backTo)}>
          {t('common.cancel')}
        </Button>
        <Button onClick={() => void handleSave()} disabled={submitted && blocked} loading={saving}>
          {t('common.save')}
        </Button>
      </div>
    </div>
  )
}
