/** «Новый аддендум»: the terms as they stand, edited in place; what differs is
 * the endorsement. The values are checked again by the database. */

import { Ban } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { AmountInput, Button, Callout, DateInput, Field, Modal, Textarea } from '../../../components/ui'
import { amountToPlain, parseAmount } from '../../../components/ui/amount'
import { formatDate } from '../../../lib/format'
import { refusalOr } from '../../../lib/optimistic'
import { liabilityBasis, liabilityColumns } from '../maxLiability'
import type { LiabilityBasis } from '../maxLiability'
import { MaxLiabilityField } from '../termInputs'
import type { PolicyWithRefs } from '../types'
import { useProposeEndorsement } from './api'
import { ChangesTable } from './ChangesTable'
import { ENDORSABLE_TERMS, PERIOD_TERMS, TERM_KEYS, changedTerms, firstPeriodUnder } from './model'
import type { EndorsableTerm, EndorsementChanges, TermValue } from './model'

const LIABILITY: readonly EndorsableTerm[] = ['max_liability_amount', 'max_liability_premium_multiple']
const NUMERIC = TERM_KEYS.filter((k) => ENDORSABLE_TERMS[k].kind !== 'date' && !LIABILITY.includes(k))
/** The database keeps these as NULL when the policy has none. */
const OPTIONAL: readonly EndorsableTerm[] = ['deductible_each_loss', 'aggregate_first_loss', 'estimated_annual_turnover']

export function EndorsementForm({ policy, today, onClose }: { policy: PolicyWithRefs; today: string; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const propose = useProposeEndorsement(policy.id)
  const row = policy as unknown as Record<EndorsableTerm, TermValue>
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(NUMERIC.map((k) => [k, amountToPlain(row[k] as number | null)])),
  )
  const startBasis = liabilityBasis(policy.max_liability_amount, policy.max_liability_premium_multiple)
  const [basis, setBasis] = useState<LiabilityBasis>(startBasis)
  const [liability, setLiability] = useState(
    amountToPlain(startBasis === 'amount' ? policy.max_liability_amount : policy.max_liability_premium_multiple),
  )
  const [expiry, setExpiry] = useState(policy.expiry_date)
  const [from, setFrom] = useState(today)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  const changes = useMemo(() => {
    const wanted: Partial<Record<EndorsableTerm, TermValue>> = { expiry_date: expiry }
    for (const k of NUMERIC) wanted[k] = parseAmount(values[k] ?? '')
    Object.assign(wanted, liabilityColumns(basis, parseAmount(liability)))
    return changedTerms(row, wanted)
  }, [values, basis, liability, expiry, row])
  const keys = Object.keys(changes) as EndorsableTerm[]
  // A required term left empty: said at the field, never sent.
  const empty = (k: EndorsableTerm) => !OPTIONAL.includes(k) && parseAmount(values[k] ?? '') === null
  const percentage = parseAmount(values.insured_percentage ?? '')
  const badPercentage = percentage !== null && (percentage < 50 || percentage > 100)
  const missing = NUMERIC.some(empty) || badPercentage || parseAmount(liability) === null || !expiry
  const preview = Object.fromEntries(keys.map((k) => [k, { from: row[k] ?? null, to: changes[k] ?? null }])) as EndorsementChanges
  const byPeriod = keys.some((k) => PERIOD_TERMS.includes(k))

  const submit = async () => {
    setError(null)
    try {
      await propose.mutateAsync({ effectiveDate: from, changes, reason })
      onClose()
    } catch (failure) {
      setError(refusalOr(failure, 'common.saveFailed'))
    }
  }

  return (
    <Modal
      icon={<Ban />}
      tone="danger"
      open
      wide
      onClose={onClose}
      title={t('policies.endorsements.newTitle', { number: policy.policy_number })}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            onClick={() => void submit()}
            loading={propose.isPending}
            disabled={keys.length === 0 || missing || !from || !reason.trim()}
          >
            {t('policies.endorsements.propose')}
          </Button>
        </>
      }
    >
      <p className="text-small text-slate-600">{t('policies.endorsements.newHint')}</p>
      <div className="grid gap-4 md:grid-cols-2">
        {NUMERIC.map((k) => {
          const { label, kind } = ENDORSABLE_TERMS[k]
          return (
            <Field key={k} label={t(label)}>
              <AmountInput
                value={values[k] ?? ''}
                onChange={(v) => setValues((old) => ({ ...old, [k]: v }))}
                decimals={kind === 'days' ? 0 : kind === 'rate' ? 5 : 2}
                suffix={
                  kind === 'days' ? t('policies.terms.daysSuffix') : kind === 'money' ? policy.currency_code : '%'
                }
                invalid={empty(k) || (k === 'insured_percentage' && badPercentage)}
              />
              {(empty(k) || (k === 'insured_percentage' && badPercentage)) && (
                <span className="mt-1 block text-caption text-neg-500">
                  {t(empty(k) ? 'policies.validation.required' : 'policies.validation.insuredPctRange')}
                </span>
              )}
            </Field>
          )
        })}
        <MaxLiabilityField
          basis={basis}
          onBasisChange={setBasis}
          value={liability}
          onChange={setLiability}
          currency={policy.currency_code}
          invalid={parseAmount(liability) === null}
        />
        <Field label={t('policies.fields.expiryDate')}>
          <DateInput value={expiry} min={from || today} onChange={setExpiry} />
        </Field>
      </div>

      {keys.length > 0 ? (
        <section className="rounded-lg border border-slate-200 px-4 py-3">
          <h3 className="mb-1 text-body font-semibold text-slate-900">{t('policies.endorsements.whatChanges')}</h3>
          <ChangesTable changes={preview} currency={policy.currency_code} t={t} locale={i18n.language} />
        </section>
      ) : (
        <Callout tone="info" title={t('policies.endorsements.nothingChanged')} />
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Field label={t('policies.endorsements.effectiveDate')} hint={t('policies.endorsements.effectiveHint')}>
          <DateInput value={from} min={today} onChange={setFrom} />
        </Field>
        <Field label={t('policies.endorsements.reason')} hint={t('policies.endorsements.reasonHint')}>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} />
        </Field>
      </div>
      {byPeriod && from && (
        <p className="text-small text-slate-600">
          {t('policies.endorsements.periodHint', {
            date: formatDate(firstPeriodUnder(from, policy.declaration_frequency), i18n.language),
          })}
        </p>
      )}
      {error && (
        <p className="text-small text-neg-500" role="alert">
          {t(error)}
        </p>
      )}
    </Modal>
  )
}
