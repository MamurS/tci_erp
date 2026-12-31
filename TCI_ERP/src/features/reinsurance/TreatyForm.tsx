/**
 * A treaty in draft: what kind it is, its terms, the layers, the reinsurers —
 * and beside them what it does on one buyer. A draft may be saved unfinished;
 * what still lacks for activation is named under the form.
 */

import { Layers, Plus, ScrollText, Trash2, Umbrella, Users } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  AmountInput,
  Button,
  Callout,
  ChoiceCards,
  Combobox,
  DateInput,
  Field,
  FieldGroup,
  Input,
  Modal,
  Segmented,
  Select,
  Textarea,
} from '../../components/ui'
import { parseAmount } from '../../components/ui/amount'
import { todayIso } from '../../components/ui/dateEntry'
import { formatAmount, formatPercent } from '../../lib/format'
import { refusalOr } from '../../lib/optimistic'
import { useCountries, useCurrencies } from '../entities/api'
import { EntityPicker } from '../entities/EntityPicker'
import { FormSection } from '../policies/terms/TermsFields'
import { useCountryName } from '../portfolio/useCountryName'
import { useSaveTreaty } from './api'
import {
  EMPTY_LAYER,
  TREATY_BASES,
  TREATY_KINDS,
  activationGaps,
  draftOf,
  emptyTreaty,
  maySave,
  savePayload,
  shareTotal,
  treatyExample,
} from './model'
import type { Layer, Participant, Treaty, TreatyBasis, TreatyDraft } from './model'
import { LayerTower } from './parts'

export function TreatyForm({
  treaty,
  onClose,
  onSaved,
}: {
  treaty: Treaty | null
  onClose: () => void
  onSaved?: (id: string) => void
}) {
  const { t } = useTranslation()
  const save = useSaveTreaty()
  const { data: currencies } = useCurrencies()
  const [initial] = useState<TreatyDraft>(() =>
    treaty ? draftOf(treaty) : emptyTreaty(todayIso()),
  )
  const [draft, setDraft] = useState(initial)
  const [error, setError] = useState<string | null>(null)
  const set = (patch: Partial<TreatyDraft>) => setDraft((d) => ({ ...d, ...patch }))
  const payload = savePayload(draft)
  const gaps = activationGaps({
    ...(payload.terms as Pick<
      Treaty,
      | 'kind'
      | 'cession_pct'
      | 'max_buyer_liability'
      | 'commission_pct'
      | 'sl_attachment_pct'
      | 'sl_limit_pct'
    >),
    participants: payload.participants as Participant[],
    layers: payload.layers as Layer[],
  })
  const ccy = draft.currency_code
  const amount = (
    key:
      | 'max_buyer_liability'
      | 'cession_pct'
      | 'commission_pct'
      | 'sl_attachment_pct'
      | 'sl_limit_pct'
      | 'max_payment_terms_days',
    suffix: string,
    decimals: number,
  ) => (
    <Field label={t(`reinsurance.fields.${key}`)} hint={t(`reinsurance.hints.${key}`)}>
      <AmountInput
        value={draft[key]}
        onChange={(v) => set({ [key]: v })}
        suffix={suffix}
        decimals={decimals}
      />
    </Field>
  )

  const submit = async () => {
    setError(null)
    try {
      const saved = await save.mutateAsync({ id: treaty?.id ?? null, draft })
      onClose()
      onSaved?.(saved.id)
    } catch (failure) {
      setError(refusalOr(failure, 'common.saveFailed'))
    }
  }

  return (
    <Modal
      beside
      open
      size="studio"
      flush
      icon={<Umbrella />}
      title={t(treaty ? 'reinsurance.form.editTitle' : 'reinsurance.form.newTitle')}
      description={treaty?.treaty_number}
      unsaved={draft !== initial}
      onClose={onClose}
      status={
        error ? (
          <span role="alert" className="font-medium text-danger-700">
            {t(error)}
          </span>
        ) : !maySave(draft) ? (
          t('reinsurance.form.needed')
        ) : gaps.length ? (
          <span>
            <span className="font-semibold text-slate-800">
              {t('reinsurance.form.beforeActive')}
            </span>{' '}
            {gaps.map((g) => t(`reinsurance.gaps.${g}`)).join(' · ')}
          </span>
        ) : (
          t('reinsurance.form.complete')
        )
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button onClick={() => void submit()} loading={save.isPending} disabled={!maySave(draft)}>
            {t('reinsurance.form.save')}
          </Button>
        </>
      }
    >
      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,calc(24rem*var(--ui-text,1)))] lg:overflow-hidden">
        <div className="scrollbar-thin flex min-w-0 flex-col gap-4 bg-canvas p-4 sm:p-6 lg:min-h-0 lg:overflow-y-auto">
          <FormSection icon={<ScrollText />} title={t('reinsurance.form.treaty')}>
            <ChoiceCards
              value={draft.kind}
              columns={3}
              label={t('reinsurance.fields.kind')}
              options={TREATY_KINDS.map((key) => ({
                key,
                title: t(`reinsurance.kinds.${key}`),
                description: t(`reinsurance.kindHints.${key}`),
              }))}
              onChange={(kind) => set({ kind })}
            />
            <Field label={t('reinsurance.fields.name')}>
              <Input
                value={draft.name}
                onChange={(e) => set({ name: e.target.value })}
                maxLength={200}
                autoFocus={!treaty}
              />
            </Field>
            <div className="grid items-start gap-4 sm:grid-cols-3">
              <Field label={t('reinsurance.fields.period_from')}>
                <DateInput
                  value={draft.period_from}
                  onChange={(period_from) => set({ period_from })}
                />
              </Field>
              <Field label={t('reinsurance.fields.period_to')}>
                <DateInput
                  value={draft.period_to}
                  onChange={(period_to) => set({ period_to })}
                  min={draft.period_from}
                />
              </Field>
              <Field label={t('policies.fields.currency')}>
                <Select value={ccy} onChange={(e) => set({ currency_code: e.target.value })}>
                  {(currencies ?? [{ code: ccy }]).map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            {draft.kind !== 'quota_share' && (
              <FieldGroup
                label={t('reinsurance.fields.basis')}
                hint={t(`reinsurance.basisHints.${draft.basis}`)}
              >
                <Segmented
                  value={draft.basis}
                  ariaLabel={t('reinsurance.fields.basis')}
                  options={TREATY_BASES.map((key) => ({
                    key,
                    label: t(`reinsurance.bases.${key}`),
                  }))}
                  onChange={(key) => set({ basis: key as TreatyBasis })}
                />
              </FieldGroup>
            )}
          </FormSection>

          <FormSection icon={<Layers />} title={t('reinsurance.form.terms')}>
            {draft.kind === 'excess_of_loss' ? (
              <LayerFields draft={draft} set={set} />
            ) : (
              <div className="grid items-start gap-4 sm:grid-cols-3">
                {draft.kind === 'quota_share' ? (
                  <>
                    {amount('cession_pct', '%', 3)}
                    {amount('max_buyer_liability', ccy, 0)}
                    {amount('commission_pct', '%', 3)}
                  </>
                ) : (
                  <>
                    {amount('sl_attachment_pct', '%', 3)}
                    {amount('sl_limit_pct', '%', 3)}
                  </>
                )}
              </div>
            )}
          </FormSection>

          {draft.kind !== 'stop_loss' && (
            <FormSection
              icon={<Umbrella />}
              title={t('reinsurance.form.exclusions')}
              hint={t('reinsurance.form.exclusionsHint')}
            >
              <div className="grid items-start gap-4 sm:grid-cols-2">
                <CountryList
                  value={draft.excluded_countries}
                  onChange={(excluded_countries) => set({ excluded_countries })}
                />
                {amount('max_payment_terms_days', t('policies.terms.daysSuffix'), 0)}
              </div>
            </FormSection>
          )}

          <FormSection
            icon={<Users />}
            title={t('reinsurance.form.panel')}
            hint={t('reinsurance.form.panelHint')}
          >
            <PanelFields draft={draft} set={set} />
          </FormSection>

          <Field label={t('reinsurance.fields.notes')}>
            <Textarea
              rows={2}
              value={draft.notes}
              onChange={(e) => set({ notes: e.target.value })}
              maxLength={2000}
            />
          </Field>
        </div>
        <aside className="scrollbar-thin min-w-0 border-t border-slate-200 p-4 sm:p-6 lg:min-h-0 lg:overflow-y-auto lg:border-t-0 lg:border-l">
          <Meaning draft={draft} />
        </aside>
      </div>
    </Modal>
  )
}

type Edit = { draft: TreatyDraft; set: (patch: Partial<TreatyDraft>) => void }

function RemoveButton({
  label,
  onClick,
  disabled,
}: {
  label: string
  onClick: () => void
  disabled: boolean
}) {
  return (
    <Button variant="ghost" aria-label={label} title={label} onClick={onClick} disabled={disabled}>
      <Trash2 />
    </Button>
  )
}

function LayerFields({ draft, set }: Edit) {
  const { t } = useTranslation()
  const change = (i: number, patch: Partial<(typeof draft.layers)[number]>) =>
    set({ layers: draft.layers.map((l, k) => (k === i ? { ...l, ...patch } : l)) })
  // The next layer starts where the last one ends — the database asks for it.
  const add = () => {
    const last = draft.layers.at(-1)
    const start = last
      ? (parseAmount(last.retention) ?? 0) + (parseAmount(last.layer_limit) ?? 0)
      : 0
    set({ layers: [...draft.layers, { ...EMPTY_LAYER, retention: start ? String(start) : '' }] })
  }
  return (
    <div className="flex flex-col gap-4">
      {draft.layers.map((l, i) => (
        <fieldset
          key={i}
          className="flex min-w-0 flex-col gap-3 rounded-lg border border-slate-200 p-4"
        >
          <div className="flex items-center justify-between gap-3">
            <legend className="contents">
              <span className="text-small font-semibold text-slate-800">
                {t('reinsurance.layers.name', { number: i + 1 })}
              </span>
            </legend>
            <RemoveButton
              label={t('reinsurance.layers.remove', { number: i + 1 })}
              disabled={draft.layers.length === 1}
              onClick={() => set({ layers: draft.layers.filter((_, k) => k !== i) })}
            />
          </div>
          <div className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {(
              ['retention', 'layer_limit', 'deposit_premium', 'rate_pct', 'reinstatements'] as const
            ).map((key) => (
              <Field
                key={key}
                label={t(`reinsurance.layers.${key}`)}
                hint={
                  key === 'reinstatements' ? t('reinsurance.layers.reinstatementsHint') : undefined
                }
              >
                <AmountInput
                  value={l[key]}
                  onChange={(v) => change(i, { [key]: v })}
                  decimals={key === 'rate_pct' ? 4 : 0}
                  suffix={
                    key === 'rate_pct'
                      ? '%'
                      : key === 'reinstatements'
                        ? undefined
                        : draft.currency_code
                  }
                />
              </Field>
            ))}
          </div>
        </fieldset>
      ))}
      <div>
        <Button variant="secondary" onClick={add} disabled={draft.layers.length >= 20}>
          <Plus />
          {t('reinsurance.layers.add')}
        </Button>
      </div>
    </div>
  )
}

function PanelFields({ draft, set }: Edit) {
  const { t, i18n } = useTranslation()
  const total = shareTotal(draft.participants)
  const left = Math.round((100 - total) * 1000) / 1000
  const change = (i: number, patch: Partial<(typeof draft.participants)[number]>) =>
    set({ participants: draft.participants.map((p, k) => (k === i ? { ...p, ...patch } : p)) })
  return (
    <div className="flex flex-col gap-4">
      {draft.participants.map((p, i) => (
        <div
          key={i}
          className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_calc(8rem*var(--ui-text,1))_auto_auto]"
        >
          <Field label={t('reinsurance.fields.reinsurer')}>
            <EntityPicker
              value={p.entity_id}
              onChange={(entity_id) => change(i, { entity_id })}
              exclude={draft.participants.flatMap((x, k) =>
                k !== i && x.entity_id ? [x.entity_id] : [],
              )}
              allowRequest
            />
          </Field>
          <Field label={t('reinsurance.fields.share')}>
            <AmountInput
              value={p.share_pct}
              onChange={(share_pct) => change(i, { share_pct })}
              suffix="%"
              decimals={3}
            />
          </Field>
          <label className="flex min-h-11 items-center gap-2 text-small font-medium text-slate-700">
            <input
              type="radio"
              name="treaty-lead"
              className="size-4 accent-accent-600"
              checked={p.is_lead}
              onChange={() =>
                set({
                  participants: draft.participants.map((x, k) => ({ ...x, is_lead: k === i })),
                })
              }
            />
            {t('reinsurance.fields.lead')}
          </label>
          <RemoveButton
            label={t('reinsurance.form.removeReinsurer')}
            disabled={draft.participants.length === 1}
            onClick={() => {
              const rest = draft.participants.filter((_, k) => k !== i)
              set({
                participants: rest.some((x) => x.is_lead)
                  ? rest
                  : rest.map((x, k) => ({ ...x, is_lead: k === 0 })),
              })
            }}
          />
        </div>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          variant="secondary"
          onClick={() =>
            set({
              participants: [
                ...draft.participants,
                { entity_id: null, share_pct: left > 0 ? String(left) : '', is_lead: false },
              ],
            })
          }
        >
          <Plus />
          {t('reinsurance.form.addReinsurer')}
        </Button>
        <span
          className={`text-small font-medium tabular-nums ${left === 0 ? 'text-success-700' : 'text-warning-700'}`}
          aria-live="polite"
        >
          {left === 0
            ? t('reinsurance.form.placed')
            : t(left > 0 ? 'reinsurance.form.leftToPlace' : 'reinsurance.form.overPlaced', {
                share: formatPercent(Math.abs(left) / 100, i18n.language),
              })}
        </span>
      </div>
    </div>
  )
}

/** Excluded countries: found by name, shown as chips a press removes. */
function CountryList({
  value,
  onChange,
}: {
  value: string[]
  onChange: (codes: string[]) => void
}) {
  const { t } = useTranslation()
  const { data } = useCountries()
  const name = useCountryName()
  return (
    <FieldGroup label={t('reinsurance.fields.excluded_countries')}>
      <div className="flex flex-col gap-3">
        <Combobox
          value={null}
          onChange={(code) => code && onChange([...value, code])}
          options={(data ?? [])
            .filter((c) => !value.includes(c.code))
            .map((c) => ({ id: c.code, label: name(c.code), keywords: [c.code, c.name_en] }))}
          placeholder={t('reinsurance.fields.addCountry')}
        />
        {value.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {value.map((code) => (
              <Button
                key={code}
                size="sm"
                variant="secondary"
                onClick={() => onChange(value.filter((c) => c !== code))}
                title={t('reinsurance.fields.removeCountry', { country: name(code) })}
              >
                {name(code)} ×
              </Button>
            ))}
          </div>
        )}
      </div>
    </FieldGroup>
  )
}

function Meaning({ draft }: { draft: TreatyDraft }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const example = treatyExample(draft)
  const money = (v: number) => `${formatAmount(v, locale, 0)} ${draft.currency_code}`
  const attach = parseAmount(draft.sl_attachment_pct)
  const limit = parseAmount(draft.sl_limit_pct)
  const layers = draft.layers.flatMap((l) => {
    const retention = parseAmount(l.retention)
    const layer_limit = parseAmount(l.layer_limit)
    return retention && layer_limit ? [{ retention, layer_limit }] : []
  })
  return (
    <div className="flex flex-col gap-5" data-treaty-meaning>
      <h3 className="text-body font-semibold text-slate-800">{t('reinsurance.meaning.title')}</h3>
      {draft.kind === 'stop_loss' ? (
        attach && limit ? (
          <p className="text-body text-slate-700">
            {t('reinsurance.meaning.stopLoss', {
              from: formatPercent(attach / 100, locale),
              to: formatPercent((attach + limit) / 100, locale),
            })}
          </p>
        ) : (
          <Callout title={t('reinsurance.meaning.fill')} />
        )
      ) : example ? (
        <>
          <p className="text-small text-slate-600">
            {t('reinsurance.meaning.oneBuyer', { amount: money(example.liability) })}
          </p>
          <div>
            <p className="text-small text-slate-600">{t('reinsurance.meaning.reinsurers')}</p>
            <p className="font-display text-headline font-bold text-accent-700 tabular-nums">
              {money(example.ceded)}
            </p>
          </div>
          <div>
            <p className="text-small text-slate-600">{t('reinsurance.split.net')}</p>
            <p className="font-display text-headline font-bold text-slate-800 tabular-nums">
              {money(example.kept)}
            </p>
          </div>
          <div aria-hidden className="flex h-3 overflow-hidden rounded-full bg-slate-100">
            <span
              className="bg-accent-600"
              style={{ width: `${(example.ceded / example.liability) * 100}%` }}
            />
            <span className="flex-1 bg-warning-300" />
          </div>
          {draft.kind === 'quota_share' && (
            <p className="text-small text-slate-600">
              {t('reinsurance.meaning.capacity', {
                amount: money(parseAmount(draft.max_buyer_liability) ?? 0),
              })}
            </p>
          )}
          {draft.kind === 'excess_of_loss' && (
            <LayerTower layers={layers} currency={draft.currency_code} />
          )}
        </>
      ) : (
        <Callout title={t('reinsurance.meaning.fill')} />
      )}
    </div>
  )
}
