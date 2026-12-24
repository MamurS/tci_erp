/** One invoice of a claim: entering or correcting it, and disagreeing with
 * the system's verdict on it. */

import { CircleCheck, CircleDashed, CircleX, FileText, PenLine } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  AmountInput,
  Button,
  Callout,
  ChoiceCards,
  Chips,
  DateInput,
  Field,
  FieldGroup,
  Input,
  Modal,
  Textarea,
} from '../../components/ui'
import { amountToPlain } from '../../components/ui/amount'
import { formatAmount } from '../../lib/format'
import { useClearOverride, useOverrideVerdict, useSaveClaimInvoice } from './api'
import { INVOICE_TERMS, addDays, invoiceReading } from './assessment'
import type { InvoiceDraft } from './assessment'
import { decidingReasons } from './coverage'
import { claimErrorKey } from './errors'
import type { Claim, ClaimInvoiceCoverage, CoverageVerdict } from './types'

const SHARES = [75, 50, 25] as const

export function OverrideModal({
  claim,
  line,
  onClose,
}: {
  claim: Claim
  line: ClaimInvoiceCoverage
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const override = useOverrideVerdict()
  const clear = useClearOverride()
  const [verdict, setVerdict] = useState<CoverageVerdict | null>(line.override_verdict)
  const [partial, setPartial] = useState(
    line.override_verdict === 'partial' ? amountToPlain(line.override_covered_amount) : '',
  )
  const [justification, setJustification] = useState(line.override_justification ?? '')
  const [error, setError] = useState<string | null>(null)

  const whole = Number(line.claimable_amount)
  const system = Number(line.system_covered_amount ?? 0)
  const money = (v: number) => `${formatAmount(v, i18n.language)} ${claim.currency_code}`
  const amount = verdict === 'covered' ? whole : verdict === 'partial' ? Number(partial || 0) : 0
  const tooMuch = amount > whole
  const amountMissing = verdict === 'partial' && !(amount > 0)
  const reasonMissing = justification.trim() === ''
  const ready = verdict !== null && !tooMuch && !amountMissing && !reasonMissing

  // The system's own part of the amount first, then plain shares.
  const offers = [
    ...(system > 0 && system < whole
      ? [{ key: 'system', amount: system, label: `${t('claims.override.system')} · ${money(system)}` }]
      : []),
    ...SHARES.map((pct) => {
      const part = Math.round(whole * pct) / 100
      return { key: String(pct), amount: part, label: `${t('claims.override.share', { pct })} · ${money(part)}` }
    }).filter((o) => o.amount !== system),
  ]

  const fail = (e: unknown) => {
    const k = claimErrorKey(e)
    setError(k ? t(k) : t('common.somethingWentWrong'))
  }

  return (
    <Modal
      open
      size="lg"
      icon={<PenLine />}
      title={t('claims.override.title', { invoice: line.invoice_number })}
      description={t('claims.override.hint')}
      unsaved={verdict !== line.override_verdict || justification !== (line.override_justification ?? '')}
      onClose={onClose}
      status={
        verdict === null || tooMuch
          ? undefined
          : amountMissing
            ? t('claims.override.amountMissing')
            : reasonMissing
              ? t('claims.override.reasonMissing')
              : undefined
      }
      footer={
        <>
          {line.is_overridden && (
            <Button
              variant="secondary"
              loading={clear.isPending}
              onClick={() =>
                clear
                  .mutateAsync({ claim_id: claim.id, claim_invoice_id: line.claim_invoice_id })
                  .then(onClose)
                  .catch(fail)
              }
            >
              {t('claims.actions.clearOverride')}
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            disabled={!ready}
            loading={override.isPending}
            onClick={() =>
              verdict &&
              override
                .mutateAsync({
                  claim_id: claim.id,
                  claim_invoice_id: line.claim_invoice_id,
                  verdict,
                  covered_amount: amount,
                  justification: justification.trim(),
                })
                .then(onClose)
                .catch(fail)
            }
          >
            {verdict === 'not_covered'
              ? t('claims.override.doNot')
              : ready
                ? t('claims.override.do', { amount: money(amount) })
                : t('common.save')}
          </Button>
        </>
      }
    >
      {error && <Callout tone="neg" title={error} />}

      <div className="rounded-xl bg-slate-50 px-4 py-3 text-small">
        <p className="text-caption text-slate-600">{t('claims.detail.systemSaid')}</p>
        <p className="font-semibold text-slate-900">
          {t(`claims.verdicts.${line.system_verdict ?? 'not_covered'}`)} · {money(system)}
        </p>
        <p className="text-slate-600">
          {decidingReasons(line.system_reasons ?? [])
            .map((r) => t(`claims.reasons.${r}`))
            .join(' · ')}
        </p>
      </div>

      <FieldGroup label={t('claims.override.yours')}>
        <ChoiceCards<CoverageVerdict>
          label={t('claims.override.yours')}
          value={verdict}
          onChange={setVerdict}
          options={[
            {
              key: 'covered',
              title: t('claims.verdicts.covered'),
              description: t('claims.override.coveredNote', { amount: money(whole) }),
              icon: <CircleCheck />,
              tone: 'success',
            },
            {
              key: 'partial',
              title: t('claims.verdicts.partial'),
              description: t('claims.override.partialNote'),
              icon: <CircleDashed />,
              tone: 'warning',
            },
            {
              key: 'not_covered',
              title: t('claims.verdicts.not_covered'),
              description: t('claims.override.notCoveredNote'),
              icon: <CircleX />,
              tone: 'danger',
            },
          ]}
        />
      </FieldGroup>

      {verdict === 'partial' && (
        <FieldGroup label={t('claims.fields.covered')}>
          <Chips
            label={t('claims.fields.covered')}
            value={offers.find((o) => o.amount === amount)?.key ?? null}
            options={offers}
            onChange={(key) => setPartial(amountToPlain(offers.find((o) => o.key === key)?.amount ?? 0))}
          />
          <Field error={tooMuch ? t('claims.override.tooMuch', { amount: money(whole) }) : undefined}>
            <AmountInput
              large
              value={partial}
              onChange={setPartial}
              invalid={tooMuch}
              suffix={claim.currency_code}
              aria-label={t('claims.fields.covered')}
            />
          </Field>
        </FieldGroup>
      )}

      <Field label={t('claims.fields.justification')} hint={t('claims.override.justificationHint')}>
        <Textarea rows={3} value={justification} onChange={(e) => setJustification(e.target.value)} />
      </Field>
    </Modal>
  )
}

export function InvoiceModal({
  claim,
  line,
  onClose,
}: {
  claim: Claim
  /** The invoice being corrected; none = a new one. */
  line?: ClaimInvoiceCoverage
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const save = useSaveClaimInvoice()
  const [form, setForm] = useState<InvoiceDraft>({
    invoice_number: line?.invoice_number ?? '',
    invoice_date: line?.invoice_date ?? '',
    shipment_date: line?.shipment_date ?? '',
    due_date: line?.due_date ?? '',
    amount: amountToPlain(line?.amount ?? null),
    paid_amount: line && Number(line.paid_amount) > 0 ? amountToPlain(line.paid_amount) : '',
    disputed_amount: line && Number(line.disputed_amount) > 0 ? amountToPlain(line.disputed_amount) : '',
  })
  const [touched, setTouched] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const patch = (p: Partial<InvoiceDraft>) => {
    setTouched(true)
    setForm((f) => ({ ...f, ...p }))
  }
  const reading = invoiceReading(form, claim)
  const money = (v: number) => `${formatAmount(v, i18n.language)} ${claim.currency_code}`
  const terms = INVOICE_TERMS.find((n) => n === reading.terms)

  return (
    <Modal
      open
      size="lg"
      icon={<FileText />}
      title={t(line ? 'claims.line.edit' : 'claims.actions.addInvoice')}
      description={t('claims.invoiceForm.description')}
      unsaved={touched}
      onClose={onClose}
      status={reading.ready || reading.error ? undefined : t('claims.invoices.requiredHint')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            disabled={!reading.ready}
            loading={save.isPending}
            onClick={() =>
              save
                .mutateAsync({
                  claim_id: claim.id,
                  invoice_id: line?.claim_invoice_id ?? null,
                  invoice_number: form.invoice_number.trim(),
                  invoice_date: form.invoice_date,
                  shipment_date: form.shipment_date,
                  due_date: form.due_date,
                  amount: Number(form.amount),
                  paid_amount: Number(form.paid_amount || 0),
                  disputed_amount: Number(form.disputed_amount || 0),
                  note: line?.note ?? null,
                })
                .then(onClose)
                .catch((e: unknown) => {
                  const k = claimErrorKey(e)
                  setError(k ? t(k) : t('common.somethingWentWrong'))
                })
            }
          >
            {t(line ? 'claims.invoiceForm.save' : 'claims.invoiceForm.add')}
          </Button>
        </>
      }
    >
      {error && <Callout tone="neg" title={error} />}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('claims.fields.invoiceNumber')}>
          <Input autoFocus value={form.invoice_number} onChange={(e) => patch({ invoice_number: e.target.value })} />
        </Field>
        <Field label={t('claims.fields.amount')}>
          <AmountInput value={form.amount} onChange={(amount) => patch({ amount })} suffix={claim.currency_code} />
        </Field>
        <Field label={t('claims.fields.invoiceDate')}>
          <DateInput
            value={form.invoice_date}
            onChange={(next) =>
              // A term chosen as «60 days» stays sixty days, and goods usually
              // leave on the day they are invoiced.
              patch({
                invoice_date: next,
                ...(terms ? { due_date: addDays(next, terms) } : {}),
                ...(form.shipment_date === '' ? { shipment_date: next } : {}),
              })
            }
          />
        </Field>
        <Field label={t('claims.fields.shipmentDate')} hint={t('claims.shipmentDateHint')}>
          <DateInput value={form.shipment_date} onChange={(shipment_date) => patch({ shipment_date })} />
        </Field>
      </div>

      <FieldGroup label={t('claims.invoiceForm.terms')}>
        <Chips
          label={t('claims.invoiceForm.terms')}
          value={terms ? String(terms) : null}
          options={INVOICE_TERMS.map((n) => ({
            key: String(n),
            label: t('claims.invoiceForm.termDays', { count: n }),
            disabled: form.invoice_date === '',
          }))}
          onChange={(k) => patch({ due_date: addDays(form.invoice_date, Number(k)) })}
        />
        <Field
          label={t('claims.fields.dueDate')}
          className="mt-1 sm:w-[calc(50%-0.5rem)]"
          error={reading.error === 'dates' ? t('claims.errors.invoiceDates') : undefined}
        >
          <DateInput
            value={form.due_date}
            min={form.invoice_date || undefined}
            onChange={(due_date) => patch({ due_date })}
          />
        </Field>
      </FieldGroup>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('claims.fields.paidAmount')}>
          <AmountInput
            value={form.paid_amount}
            onChange={(paid_amount) => patch({ paid_amount })}
            suffix={claim.currency_code}
          />
        </Field>
        <Field label={t('claims.fields.disputedAmount')} hint={t('claims.disputedHint')}>
          <AmountInput
            value={form.disputed_amount}
            onChange={(disputed_amount) => patch({ disputed_amount })}
            suffix={claim.currency_code}
          />
        </Field>
      </div>

      <div className="flex flex-wrap items-baseline justify-between gap-x-4 rounded-xl bg-slate-50 px-4 py-3">
        <span className="text-small text-slate-700">
          {t('claims.invoiceForm.claimable')}
          <span className="block text-caption text-slate-600">{t('claims.invoiceForm.claimableNote')}</span>
        </span>
        <span className="font-display text-headline font-bold tabular-nums">{money(reading.claimable)}</span>
      </div>
      {reading.error === 'split' && <Callout tone="neg" title={t('claims.errors.invoiceSplit')} />}
      {reading.warnings.map((w) => (
        <Callout
          key={w}
          tone="warn"
          title={t(`claims.invoiceForm.warn.${w}`, { days: reading.terms, max: claim.max_payment_terms_days })}
        />
      ))}
    </Modal>
  )
}
