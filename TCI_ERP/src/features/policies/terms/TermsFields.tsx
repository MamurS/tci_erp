/**
 * The terms of cover as fields — the same on a policy draft, a submission
 * and a renewal: grouped by what they do, each with one line on what it means,
 * the common figures to press, and what the previous policy had when it
 * differs. An endorsement uses the single fields (TermField).
 */

import { ClipboardList, Coins, FileText, ShieldCheck } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { AmountInput, ChoiceCards, Field, Segmented, Select } from '../../../components/ui'
import { parseAmount } from '../../../components/ui/amount'
import { formatAmount, formatPercent } from '../../../lib/format'
import { useCurrencies } from '../../entities/api'
import { formatTerm } from '../endorsements/model'
import type { LiabilityBasis } from '../maxLiability'
import { ChoiceField, MaxLiabilityField } from '../termInputs'
import { DECLARATION_FREQUENCIES, PRODUCT_STRUCTURES } from '../types'
import type { DeclarationFrequency, ProductStructure } from '../types'
import { TERM_FIELDS, TERM_NUMBER_KEYS, TERM_SECTIONS, sameFigure, shortcuts, termsColumns } from './model'
import type { Shortcut, TermKey, TermSection, TermsDraft } from './model'

const ICONS: Record<TermSection, ReactNode> = {
  cover: <ShieldCheck />,
  premium: <Coins />,
  operation: <ClipboardList />,
}

export function FormSection({ icon, title, hint, children }: { icon: ReactNode; title: string; hint?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex min-w-0 flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-card sm:p-5">
      <header className="flex min-w-0 items-start gap-3">
        <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent-50 text-accent-700 [&_svg]:size-5">
          {icon}
        </span>
        <div className="min-w-0">
          <h2 className="text-body font-semibold text-slate-800">{title}</h2>
          {hint && <p className="text-caption text-slate-600">{hint}</p>}
        </div>
      </header>
      {children}
    </section>
  )
}

export function TermsFields({
  draft,
  onChange,
  message,
  baseline,
  lead,
  tail,
}: {
  draft: TermsDraft
  onChange: (patch: Partial<TermsDraft>) => void
  /** What is wrong with a field, or worth a second look. */
  message?: (field: string) => ReactNode
  /** The terms these ones follow (a renewal's previous policy). */
  baseline?: TermsDraft | null
  /** Fields of the first section before the terms (who, number, period). */
  lead?: ReactNode
  /** Fields after the last term (a note). */
  tail?: ReactNode
}) {
  const { t } = useTranslation()
  const { data: currencies } = useCurrencies()
  return (
    <>
      <FormSection icon={<FileText />} title={t('policies.termGroups.contract')} hint={t('policies.studio.sections.contract')}>
        {lead}
        <div className="flex min-w-0 flex-col gap-2">
          <span className="text-small font-medium text-slate-700">{t('policies.fields.productStructure')}</span>
          <ChoiceCards<ProductStructure>
            value={draft.product_structure || null}
            label={t('policies.fields.productStructure')}
            options={PRODUCT_STRUCTURES.map((s) => ({
              key: s,
              title: t(`policies.structures.${s}`),
              description: t(`policies.studio.structures.${s}`),
            }))}
            onChange={(product_structure) => onChange({ product_structure })}
          />
        </div>
        <div className="grid items-start gap-4 md:grid-cols-2">
          <Field label={t('policies.fields.currency')}>
            <Select value={draft.currency_code} onChange={(e) => onChange({ currency_code: e.target.value })}>
              {!draft.currency_code && <option value="">{t('common.notSelected')}</option>}
              {/* The draft's own currency shows before the list has loaded. */}
              {draft.currency_code && !currencies?.some((c) => c.code === draft.currency_code) && (
                <option value={draft.currency_code}>{draft.currency_code}</option>
              )}
              {(currencies ?? []).map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code}
                </option>
              ))}
            </Select>
          </Field>
          <ChoiceField label={t('policies.terms.declarationFrequency')}>
            <Segmented
              value={draft.declaration_frequency}
              ariaLabel={t('policies.terms.declarationFrequency')}
              options={DECLARATION_FREQUENCIES.map((f) => ({ key: f, label: t(`policies.frequencies.${f}`) }))}
              onChange={(key) => onChange({ declaration_frequency: key as DeclarationFrequency })}
            />
          </ChoiceField>
        </div>
      </FormSection>

      {TERM_SECTIONS.map((section) => (
        <FormSection
          key={section}
          icon={ICONS[section]}
          title={t(`policies.termGroups.${section}`)}
          hint={t(`policies.studio.sections.${section}`)}
        >
          <div className="grid items-start gap-x-5 gap-y-5 md:grid-cols-2">
            {TERM_NUMBER_KEYS.filter((k) => TERM_FIELDS[k].section === section).map((k) => (
              <TermField key={k} term={k} draft={draft} onChange={onChange} message={message?.(k)} baseline={baseline} />
            ))}
            {section === 'cover' && (
              <LiabilityTerm draft={draft} onChange={onChange} message={message?.('max_liability')} baseline={baseline} />
            )}
          </div>
          {section === 'operation' && tail}
        </FormSection>
      ))}
    </>
  )
}

/** One term: the figure, what it means, the common figures to press. */
export function TermField({
  term,
  draft,
  onChange,
  message,
  baseline,
}: {
  term: TermKey
  draft: TermsDraft
  onChange: (patch: Partial<TermsDraft>) => void
  message?: ReactNode
  baseline?: TermsDraft | null
}) {
  const { t } = useTranslation()
  const locale = useLocale()
  const { kind, label } = TERM_FIELDS[term]
  return (
    <div className="flex min-w-0 flex-col gap-2" data-term={term}>
      <Field label={t(label)} hint={t(`policies.studio.hints.${term}`)}>
        <AmountInput
          value={draft[term]}
          onChange={(value) => onChange({ [term]: value })}
          decimals={kind === 'days' ? 0 : kind === 'rate' ? 5 : 2}
          suffix={kind === 'days' ? t('policies.terms.daysSuffix') : kind === 'money' ? draft.currency_code || undefined : '%'}
        />
        {message}
      </Field>
      <Shortcuts
        label={t(label)}
        items={shortcuts(term, draft)}
        current={draft[term]}
        currency={draft.currency_code}
        onPress={(value) => onChange({ [term]: value })}
      />
      {baseline && !sameTerm(baseline[term], draft[term]) && (
        <Before>{formatTerm(term, parseAmount(baseline[term]), baseline.currency_code, locale, t)}</Before>
      )}
    </div>
  )
}

export function LiabilityTerm({
  draft,
  onChange,
  message,
  baseline,
}: {
  draft: TermsDraft
  onChange: (patch: Partial<TermsDraft>) => void
  message?: ReactNode
  baseline?: TermsDraft | null
}) {
  const { t } = useTranslation()
  const locale = useLocale()
  const before = baseline && termsColumns(baseline)
  const changed =
    baseline &&
    (baseline.max_liability_basis !== draft.max_liability_basis || !sameTerm(baseline.max_liability_value, draft.max_liability_value))
  return (
    <div className="flex min-w-0 flex-col gap-2 md:col-span-2" data-term="max_liability">
      <MaxLiabilityField
        basis={draft.max_liability_basis}
        onBasisChange={(basis: LiabilityBasis) => onChange({ max_liability_basis: basis, max_liability_value: '' })}
        value={draft.max_liability_value}
        onChange={(max_liability_value) => onChange({ max_liability_value })}
        currency={draft.currency_code}
        message={message}
      />
      <p className="text-caption text-slate-600">{t('policies.studio.hints.max_liability')}</p>
      <Shortcuts
        label={t('policies.terms.maxLiability')}
        items={shortcuts('max_liability', draft)}
        current={draft.max_liability_value}
        currency={draft.max_liability_basis === 'amount' ? draft.currency_code : ''}
        onPress={(max_liability_value) => onChange({ max_liability_value })}
      />
      {changed && before && (
        <Before>
          {before.max_liability_amount !== null
            ? formatTerm('max_liability_amount', before.max_liability_amount, baseline.currency_code, locale, t)
            : formatTerm('max_liability_premium_multiple', before.max_liability_premium_multiple, baseline.currency_code, locale, t)}
        </Before>
      )}
    </div>
  )
}

const useLocale = () => useTranslation().i18n.language
const sameTerm = (a: string, b: string) => (!a.trim() && !b.trim()) || sameFigure(a, b)

function Before({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  return (
    <p className="text-caption text-accent-700" data-was>
      {t('policies.studio.before')} <span className="font-semibold tabular-nums">{children}</span>
    </p>
  )
}

function Shortcuts({
  items,
  current,
  currency,
  label,
  onPress,
}: {
  items: readonly Shortcut[]
  current: string
  currency: string
  label: string
  onPress: (value: string) => void
}) {
  const { t } = useTranslation()
  const locale = useLocale()
  if (items.length === 0) return null
  const name = (s: Shortcut) =>
    s.kind === 'percent'
      ? formatPercent(s.figure / 100, locale, 0)
      : s.kind === 'days'
        ? String(s.figure)
        : s.kind === 'ofExpected'
          ? t('policies.studio.ofExpected', { pct: formatPercent(s.figure / 100, locale, 0) })
          : t('policies.studio.times', { n: s.figure })
  const money = (s: Shortcut) =>
    currency && (s.kind === 'ofExpected' || s.kind === 'timesPremium')
      ? `${formatAmount(Number(s.value), locale)} ${currency}`
      : undefined
  return (
    <div role="group" aria-label={t('policies.studio.shortcuts', { term: label })} className="flex min-w-0 flex-wrap gap-2">
      {items.map((s) => {
        const on = sameFigure(current, s.value)
        return (
          <button
            key={s.key}
            type="button"
            aria-pressed={on}
            title={money(s)}
            onClick={() => onPress(s.value)}
            className={`inline-flex min-h-7 items-center rounded-full border px-3 text-caption font-medium tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-500 ${
              on
                ? 'border-accent-600 bg-accent-50 text-accent-700'
                : 'border-slate-300 bg-white text-slate-700 hover:border-slate-500'
            }`}
          >
            {name(s)}
          </button>
        )
      })}
    </div>
  )
}
