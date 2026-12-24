/**
 * «Выпустить полис» — the bind step. The submission's agreed terms become a
 * policy; only the number and the cover period are entered here, because
 * everything else was settled during the commercial review and is projected
 * verbatim by tci.bind_insurance_request.
 */

import { FileText } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import { Button, Callout, DateInput, Field, Input, KeyFigures, Modal } from '../../components/ui'
import { EM_DASH, formatAmount } from '../../lib/format'
import { usePolicies } from '../policies/api'
import { draftFromTerms, readTerms, termsColumns } from '../policies/terms/model'
import { useBindInsuranceRequest } from './api'
import { staffCoverRefusal } from '../risk/integration'
import { defaultBindDates, missingTerms, validateBind } from './bind'
import type { BindFormValues } from './bind'
import { suggestPolicyNumber } from './caseFile'
import type { InsuranceRequest } from './types'

interface Props {
  request: InsuranceRequest
  open: boolean
  onClose: () => void
}

export function BindPolicyModal({ request, open, onClose }: Props) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const bind = useBindInsuranceRequest(request.id)

  const { data: policies } = usePolicies()
  const [form, setForm] = useState<BindFormValues>(() => ({
    policy_number: '',
    ...defaultBindDates(new Date()),
  }))
  const suggested = suggestPolicyNumber((policies ?? []).map((p) => p.policy_number), Number(form.inception_date.slice(0, 4)))
  const reading = readTerms(termsColumns(draftFromTerms(request)))
  const money = (v: number | null) => (v === null ? EM_DASH : `${formatAmount(v, i18n.language)} ${request.currency_code ?? ''}`)
  const [submitted, setSubmitted] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)

  const missing = missingTerms(request)
  const errors = validateBind(form)
  const blocked = missing.length > 0 || Object.keys(errors).length > 0

  const set = (patch: Partial<BindFormValues>) => setForm((f) => ({ ...f, ...patch }))

  const message = (field: keyof BindFormValues) => {
    const error = submitted && errors[field]
    if (!error) return null
    return <span className="text-small text-neg-500">{t(`requests.bind.validation.${error}`)}</span>
  }

  const run = async () => {
    setSubmitted(true)
    setServerError(null)
    if (blocked) return
    try {
      const policy = await bind.mutateAsync({
        policyNumber: form.policy_number.trim(),
        inceptionDate: form.inception_date,
        expiryDate: form.expiry_date,
      })
      onClose()
      void navigate(`/policies/${policy.id}`)
    } catch (error) {
      // The function's refusals are deterministic and named; anything else is
      // genuinely unknown and says so rather than pretending to know.
      const code = (error as { code?: string } | null)?.code
      const cover = staffCoverRefusal(error)
      setServerError(
        cover
          ? t(cover)
          : code === '42501'
          ? t('requests.bind.errors.notAllowed')
          : code === 'P0001'
            ? t('requests.bind.errors.refused')
            : t('requests.bind.errors.unknown'),
      )
    }
  }

  return (
    <Modal
      icon={<FileText />}
      wide
      open={open}
      onClose={onClose}
      title={t('requests.bind.title')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button disabled={missing.length > 0} loading={bind.isPending} onClick={() => void run()}>
            {t('requests.bind.confirm')}
          </Button>
        </>
      }
    >
      <p className="text-body text-slate-600">
        {t('requests.bind.intro', { number: request.request_number })}
      </p>

      {missing.length > 0 && (
        <Callout
          tone="warn"
          title={t('requests.bind.missingTerms', {
            terms: missing.map((term) => t(`requests.terms.${term}`)).join(', '),
          })}
        />
      )}

      <KeyFigures
        className="mb-0"
        items={[
          { label: t('policies.studio.yearPremium'), value: money(reading.premiumBase) },
          { label: t('policies.terms.minimumPremium'), value: money(reading.minimumPremium) },
          { label: t('policies.terms.maxLiability'), value: money(reading.liability) },
        ]}
      />

      {serverError && (
        <div role="alert">
          <Callout tone="neg" title={serverError} />
        </div>
      )}

      <div className="flex flex-col gap-3">
        <Field label={t('policies.fields.policyNumber')}>
          <Input
            value={form.policy_number}
            onChange={(e) => set({ policy_number: e.target.value })}
          />
          {message('policy_number')}
          {suggested && form.policy_number !== suggested && (
            <button
              type="button"
              className="min-h-6 self-start text-small text-accent-700 hover:underline"
              onClick={() => set({ policy_number: suggested })}
            >
              {t('requests.bind.useNumber', { number: suggested })}
            </button>
          )}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('policies.fields.inceptionDate')}>
            <DateInput value={form.inception_date} onChange={(iso) => set({ inception_date: iso })} />
            {message('inception_date')}
          </Field>
          <Field label={t('policies.fields.expiryDate')}>
            <DateInput
              value={form.expiry_date}
              min={form.inception_date || undefined}
              onChange={(iso) => set({ expiry_date: iso })}
            />
            {message('expiry_date')}
          </Field>
        </div>
      </div>

      <p className="text-small text-slate-600">{t('requests.bind.note')}</p>
    </Modal>
  )
}
