/** «Новый аддендум»: press the terms that change, give each its new figure,
 * see what it does to the premium and to a loss, say from when and why. Only
 * what differs is sent; the values are checked again by the database. */

import { FilePen } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { AmountInput, Button, Callout, DateInput, Field, FieldGroup, Modal, Textarea } from '../../../components/ui'
import { amountToPlain, parseAmount } from '../../../components/ui/amount'
import { formatDate } from '../../../lib/format'
import { refusalOr } from '../../../lib/optimistic'
import { LiabilityTerm, TermField } from '../terms/TermsFields'
import { TariffReading } from '../../tariff/TariffReading'
import { TermsReading } from '../terms/TermsReading'
import { OPTIONAL_TERMS, TERM_FIELDS, TERM_NUMBER_KEYS, draftFromTerms, termsColumns } from '../terms/model'
import type { TermKey, TermsDraft } from '../terms/model'
import type { PolicyWithRefs } from '../types'
import { useProposeEndorsement } from './api'
import { ChangesTable } from './ChangesTable'
import { PERIOD_TERMS, changedTerms, firstPeriodUnder } from './model'
import type { EndorsableTerm, EndorsementChanges, TermValue } from './model'

type Choice = TermKey | 'max_liability' | 'noa_window_days' | 'expiry_date'
const CHOICES: readonly { group: 'cover' | 'premium' | 'operation'; terms: readonly Choice[] }[] = [
  { group: 'cover', terms: [...TERM_NUMBER_KEYS.filter((k) => TERM_FIELDS[k].section === 'cover'), 'max_liability'] },
  { group: 'premium', terms: TERM_NUMBER_KEYS.filter((k) => TERM_FIELDS[k].section === 'premium') },
  { group: 'operation', terms: [...TERM_NUMBER_KEYS.filter((k) => TERM_FIELDS[k].section === 'operation'), 'noa_window_days', 'expiry_date'] },
]
const LABEL: Record<Exclude<Choice, TermKey>, string> = {
  max_liability: 'policies.terms.maxLiability',
  noa_window_days: 'policies.terms.noaWindow',
  expiry_date: 'policies.fields.expiryDate',
}
const labelOf = (c: Choice) => (c in TERM_FIELDS ? TERM_FIELDS[c as TermKey].label : LABEL[c as Exclude<Choice, TermKey>])

export function EndorsementForm({ policy, today, onClose }: { policy: PolicyWithRefs; today: string; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const propose = useProposeEndorsement(policy.id)
  const row = policy as unknown as Record<EndorsableTerm, TermValue>
  const before = useMemo(() => draftFromTerms(policy), [policy])
  const [draft, setDraft] = useState<TermsDraft>(before)
  const [noa, setNoa] = useState(amountToPlain(policy.noa_window_days))
  const [expiry, setExpiry] = useState(policy.expiry_date)
  const [chosen, setChosen] = useState<readonly Choice[]>([])
  const [from, setFrom] = useState(today)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  const set = (patch: Partial<TermsDraft>) => setDraft((d) => ({ ...d, ...patch }))
  // Taking a term off the list puts its figure back: what is not shown is not changed.
  const toggle = (c: Choice) => {
    if (!chosen.includes(c)) return setChosen([...chosen, c])
    setChosen(chosen.filter((x) => x !== c))
    if (c === 'noa_window_days') setNoa(amountToPlain(policy.noa_window_days))
    else if (c === 'expiry_date') setExpiry(policy.expiry_date)
    else if (c === 'max_liability')
      set({ max_liability_basis: before.max_liability_basis, max_liability_value: before.max_liability_value })
    else set({ [c]: before[c] })
  }

  const changes = useMemo(
    () => changedTerms(row, { ...termsColumns(draft), noa_window_days: parseAmount(noa), expiry_date: expiry }),
    [draft, noa, expiry, row],
  )
  const keys = Object.keys(changes) as EndorsableTerm[]
  // A required term left empty: said at the field, never sent.
  const problem = (c: Choice): string | null => {
    if (c === 'expiry_date') return expiry ? null : 'required'
    const value = parseAmount(c === 'noa_window_days' ? noa : c === 'max_liability' ? draft.max_liability_value : draft[c])
    if (value === null) return OPTIONAL_TERMS.includes(c as TermKey) ? null : 'required'
    return c === 'insured_percentage' && (value < 50 || value > 100) ? 'insuredPctRange' : null
  }
  const preview = Object.fromEntries(keys.map((k) => [k, { from: row[k] ?? null, to: changes[k] ?? null }])) as EndorsementChanges
  const byPeriod = keys.some((k) => PERIOD_TERMS.includes(k))
  const say = (c: Choice) => {
    const key = problem(c)
    return key && <span className="block text-caption font-medium text-danger-700">{t(`policies.validation.${key}`)}</span>
  }
  const todo = [
    keys.length === 0 && t('policies.endorsements.todo.change'),
    !from && t('policies.endorsements.effectiveDate'),
    !reason.trim() && t('policies.endorsements.reason'),
  ].filter(Boolean)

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
      beside
      icon={<FilePen />}
      open
      size="studio"
      flush
      unsaved={keys.length > 0 || reason.trim() !== ''}
      onClose={onClose}
      title={t('policies.endorsements.newTitle', { number: policy.policy_number })}
      description={policy.legal_entities?.name}
      status={
        error ? (
          <span className="font-medium text-danger-700" role="alert">
            {t(error)}
          </span>
        ) : todo.length > 0 ? (
          <span>
            <span className="font-semibold text-slate-800">{t('policies.endorsements.todo.title')}</span> {todo.join(' · ')}
          </span>
        ) : null
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            onClick={() => void submit()}
            loading={propose.isPending}
            disabled={keys.length === 0 || chosen.some((c) => problem(c) !== null) || !from || !reason.trim()}
          >
            {t('policies.endorsements.propose')}
          </Button>
        </>
      }
    >
      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,calc(24rem*var(--ui-text,1)))] lg:overflow-hidden">
        <div className="scrollbar-thin flex min-w-0 flex-col gap-4 bg-canvas p-4 sm:p-6 lg:min-h-0 lg:overflow-y-auto">
          <section className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-card sm:p-5">
            <div>
              <h3 className="text-body font-semibold text-slate-800">{t('policies.endorsements.whichTerms')}</h3>
              <p className="text-caption text-slate-600">{t('policies.endorsements.newHint')}</p>
            </div>
            {CHOICES.map(({ group, terms }) => (
              <FieldGroup key={group} label={t(`policies.termGroups.${group}`)}>
                <div className="flex flex-wrap gap-2">
                  {terms.map((c) => {
                    const on = chosen.includes(c)
                    return (
                      <button
                        key={c}
                        type="button"
                        aria-pressed={on}
                        onClick={() => toggle(c)}
                        className={`inline-flex min-h-8 items-center rounded-full border px-3 py-1 text-left text-small font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-500 ${
                          on ? 'border-accent-600 bg-accent-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:border-slate-500'
                        }`}
                      >
                        {t(labelOf(c))}
                      </button>
                    )
                  })}
                </div>
              </FieldGroup>
            ))}
          </section>

          {chosen.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-card sm:p-5">
              <h3 className="mb-4 text-body font-semibold text-slate-800">{t('policies.endorsements.newFigures')}</h3>
              <div className="grid items-start gap-5 md:grid-cols-2">
                {chosen.map((c) =>
                  c === 'max_liability' ? (
                    <LiabilityTerm key={c} draft={draft} onChange={set} baseline={before} message={say(c)} />
                  ) : c === 'noa_window_days' ? (
                    <Field key={c} label={t(labelOf(c))}>
                      <AmountInput value={noa} onChange={setNoa} decimals={0} suffix={t('policies.terms.daysSuffix')} />
                      {say(c)}
                    </Field>
                  ) : c === 'expiry_date' ? (
                    <Field key={c} label={t(labelOf(c))}>
                      <DateInput value={expiry} min={from || today} onChange={setExpiry} />
                      {say(c)}
                    </Field>
                  ) : (
                    <TermField key={c} term={c} draft={draft} onChange={set} baseline={before} message={say(c)} />
                  ),
                )}
              </div>
            </section>
          )}

          <section className="grid items-start gap-5 rounded-xl border border-slate-200 bg-white p-4 shadow-card sm:p-5 md:grid-cols-2">
            <Field label={t('policies.endorsements.effectiveDate')} hint={t('policies.endorsements.effectiveHint')}>
              <DateInput value={from} min={today} onChange={setFrom} />
            </Field>
            <Field label={t('policies.endorsements.reason')} hint={t('policies.endorsements.reasonHint')}>
              <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} />
            </Field>
          </section>
        </div>

        <aside className="scrollbar-thin flex min-w-0 flex-col gap-5 border-t border-slate-200 bg-white p-4 sm:p-6 lg:min-h-0 lg:overflow-y-auto lg:border-t-0 lg:border-l">
          <section>
            <h3 className="mb-1 text-body font-semibold text-slate-800">{t('policies.endorsements.whatChanges')}</h3>
            {keys.length > 0 ? (
              <ChangesTable changes={preview} currency={policy.currency_code} t={t} locale={i18n.language} />
            ) : (
              <p className="text-small text-slate-600">{t('policies.endorsements.nothingChanged')}</p>
            )}
            {byPeriod && from && (
              <Callout
                className="mt-3"
                title={t('policies.endorsements.periodHint', {
                  date: formatDate(firstPeriodUnder(from, policy.declaration_frequency), i18n.language),
                })}
              />
            )}
          </section>
          <section className="border-t border-slate-100 pt-4">
            <h3 className="mb-3 text-body font-semibold text-slate-800">{t('policies.endorsements.afterChange')}</h3>
            <TermsReading draft={draft} baseline={before} />
          </section>
          <TariffReading scope="policy" id={policy.id} draft={draft} />
        </aside>
      </div>
    </Modal>
  )
}
