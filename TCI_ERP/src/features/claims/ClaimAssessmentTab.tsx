/** The assessor's working screen: the checks the decision stands on, then the
 * invoices with what is covered on each and why. The figure and the moves are
 * in the case panel beside it. */

import { AlertTriangle, ChevronRight, CircleCheck, CircleDashed, CircleX, Plus, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import { useAuth } from '../../auth/AuthContext'
import {
  ActionsMenu,
  Badge,
  Button,
  Callout,
  Card,
  ConfirmDialog,
  DescriptionList,
  EmptyState,
  SectionTitle,
} from '../../components/ui'
import { EM_DASH, formatAmount, formatDate, formatMoment } from '../../lib/format'
import { InvoiceModal, OverrideModal } from './ClaimInvoiceModals'
import { useDeleteClaimInvoice, useVerifyCoverage } from './api'
import type { CheckState, ClaimCheck } from './assessment'
import { decidingReasons, reasonTone, verdictTone } from './coverage'
import { claimErrorKey } from './errors'
import type { Claim, ClaimInvoiceCoverage } from './types'

const CHECK_ICON: Record<CheckState, { icon: typeof CircleCheck; className: string }> = {
  ok: { icon: CircleCheck, className: 'text-success-700' },
  warn: { icon: AlertTriangle, className: 'text-warning-700' },
  fail: { icon: CircleX, className: 'text-danger-700' },
  todo: { icon: CircleDashed, className: 'text-slate-500' },
}

export function ClaimAssessmentTab({
  claim,
  lines,
  checks,
}: {
  claim: Claim
  lines: readonly ClaimInvoiceCoverage[]
  checks: readonly ClaimCheck[]
}) {
  const { t } = useTranslation()
  const { roles } = useAuth()
  const verify = useVerifyCoverage()
  const remove = useDeleteClaimInvoice()
  const [form, setForm] = useState<
    { kind: 'add' } | { kind: 'edit' | 'override' | 'remove'; line: ClaimInvoiceCoverage } | null
  >(null)
  const [error, setError] = useState<string | null>(null)

  const isClaims = roles.includes('claims')
  // Coverage and invoices move while the claim is being assessed; once decided
  // they are what the indemnity was frozen on.
  const working = ['draft', 'submitted', 'under_assessment', 'info_requested'].includes(claim.status)
  const canEdit = working && (isClaims || roles.includes('sales'))
  const canOverride = isClaims && !['paid', 'closed', 'withdrawn'].includes(claim.status)
  const fail = (e: unknown) => {
    const k = claimErrorKey(e)
    setError(k ? t(k) : t('common.somethingWentWrong'))
  }

  return (
    <div className="space-y-5">
      <Card className="p-5">
        <SectionTitle className="mb-3" hint={t('claims.checks.hint')}>
          {t('claims.checks.title')}
        </SectionTitle>
        <ul className="divide-y divide-slate-100" data-claim-checks>
          {checks.map((c) => (
            <CheckRow key={c.key} check={c} claim={claim} />
          ))}
        </ul>
      </Card>

      <Card className="p-5">
        <SectionTitle
          className="mb-3"
          hint={t('claims.invoices.hint')}
          actions={
            <>
              {isClaims && working && lines.length > 0 && (
                <Button
                  size="sm"
                  variant="secondary"
                  loading={verify.isPending}
                  onClick={() => {
                    setError(null)
                    verify.mutateAsync(claim.id).catch(fail)
                  }}
                >
                  <RefreshCw aria-hidden />
                  {t('claims.actions.verify')}
                </Button>
              )}
              {canEdit && (
                <Button size="sm" variant="secondary" onClick={() => setForm({ kind: 'add' })}>
                  <Plus aria-hidden />
                  {t('claims.actions.addInvoice')}
                </Button>
              )}
            </>
          }
        >
          {t('claims.line.title')}
        </SectionTitle>
        {error && <Callout tone="neg" title={error} className="mb-4" />}
        {lines.length === 0 ? (
          <EmptyState title={t('claims.invoices.emptyTitle')} hint={t('claims.invoices.emptyHint')} />
        ) : (
          <ul className="divide-y divide-slate-100">
            {lines.map((line) => (
              <InvoiceLine
                key={line.claim_invoice_id}
                line={line}
                actions={[
                  ...(canOverride && line.verdict_id
                    ? [{ key: 'override', label: t('claims.actions.override'), onSelect: () => setForm({ kind: 'override', line }) }]
                    : []),
                  ...(canEdit
                    ? [
                        { key: 'edit', label: t('claims.line.edit'), onSelect: () => setForm({ kind: 'edit', line }) },
                        {
                          key: 'remove',
                          label: t('claims.line.remove'),
                          danger: true,
                          onSelect: () => setForm({ kind: 'remove', line }),
                        },
                      ]
                    : []),
                ]}
              />
            ))}
          </ul>
        )}
      </Card>

      <Facts claim={claim} />

      {form?.kind === 'add' && <InvoiceModal claim={claim} onClose={() => setForm(null)} />}
      {form?.kind === 'edit' && <InvoiceModal claim={claim} line={form.line} onClose={() => setForm(null)} />}
      {form?.kind === 'override' && <OverrideModal claim={claim} line={form.line} onClose={() => setForm(null)} />}
      <ConfirmDialog
        open={form?.kind === 'remove'}
        title={t('claims.line.removeTitle')}
        message={t('claims.line.removeConfirm', {
          invoice: form?.kind === 'remove' ? form.line.invoice_number : '',
        })}
        confirmLabel={t('claims.line.remove')}
        pending={remove.isPending}
        onCancel={() => setForm(null)}
        onConfirm={() => {
          if (form?.kind !== 'remove') return
          setError(null)
          remove
            .mutateAsync({ claim_id: claim.id, invoice_id: form.line.claim_invoice_id })
            .catch(fail)
            .finally(() => setForm(null))
        }}
      />
    </div>
  )
}

function CheckRow({ check, claim }: { check: ClaimCheck; claim: Claim }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.language
  const { icon: Icon, className } = CHECK_ICON[check.state]
  const money = (v: number | undefined) =>
    v === undefined ? '' : `${formatAmount(v, locale)} ${claim.currency_code}`
  let link: ReactNode = null
  if (check.key === 'notification' && claim.overdue_notification_id)
    link = <Link to={`/overdues/${claim.overdue_notification_id}`}>{t('claims.checks.notification.open')}</Link>
  if (check.key === 'documents' && check.state === 'fail')
    link = <Link to="?tab=documents">{t('claims.checks.documents.open')}</Link>
  return (
    <li className="flex items-start gap-3 py-3 first:pt-0 last:pb-0" data-check={check.key} data-state={check.state}>
      <Icon className={`mt-0.5 size-5 shrink-0 ${className}`} role="img" aria-label={t(`claims.checks.state.${check.state}`)} />
      <div className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-4">
        <div className="min-w-0">
          <p className="text-body font-semibold text-slate-900">{t(`claims.checks.${check.key}.name`)}</p>
          <p className="text-small text-slate-600">
            {t(`claims.checks.${check.key}.${check.say}`, {
              days: check.days,
              count: check.count,
              date: check.date ? formatDate(check.date, locale) : '',
              amount: money(check.amount),
              of: money(check.of),
              list: (check.documents ?? []).map((d) => t(`claims.documentTypes.${d}`)).join(', '),
            })}
          </p>
        </div>
        {link && (
          <span className="text-small [&_a]:inline-flex [&_a]:min-h-6 [&_a]:items-center [&_a]:text-accent-600 [&_a]:hover:underline">
            {link}
          </span>
        )}
      </div>
    </li>
  )
}

const BAR = { covered: 'bg-success-500', partial: 'bg-warning-400', not_covered: 'bg-danger-500' } as const

function InvoiceLine({
  line,
  actions,
}: {
  line: ClaimInvoiceCoverage
  actions: { key: string; label: string; danger?: boolean; onSelect: () => void }[]
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.language
  const [open, setOpen] = useState(false)
  const claimable = Number(line.claimable_amount)
  const covered = line.effective_covered_amount === null ? null : Number(line.effective_covered_amount)
  const verdict = line.effective_verdict
  return (
    <li className="py-4 first:pt-0 last:pb-0" data-invoice-line>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpen((v) => !v)}
              className="flex min-h-6 min-w-0 items-center gap-1 text-left text-body font-semibold wrap-anywhere text-accent-600 hover:underline"
            >
              <ChevronRight className={`size-4 shrink-0 transition-transform ${open ? 'rotate-90' : ''}`} aria-hidden />
              {line.invoice_number}
            </button>
            <span className="text-body font-semibold tabular-nums">
              {covered === null
                ? `${formatAmount(claimable, locale)} ${line.currency_code}`
                : t('claims.line.coveredOf', {
                    covered: formatAmount(covered, locale),
                    claimable: `${formatAmount(claimable, locale)} ${line.currency_code}`,
                  })}
            </span>
          </div>
          <span aria-hidden className="mt-2 block h-2 overflow-hidden rounded-full bg-slate-200">
            {covered !== null && claimable > 0 && verdict && (
              <span
                className={`block h-full rounded-full ${BAR[verdict]}`}
                style={{ width: `${Math.min(covered / claimable, 1) * 100}%` }}
              />
            )}
          </span>
          <p className="mt-2 text-small text-slate-600">
            {[
              t('claims.line.shipped', { date: formatDate(line.shipment_date, locale) }),
              t('claims.line.due', { date: formatDate(line.due_date, locale) }),
              t('claims.line.terms', { days: line.payment_terms_days }),
            ].join(' · ')}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {verdict === null ? (
              <Badge tone="neutral">{t('claims.line.notVerified')}</Badge>
            ) : (
              <Badge tone={verdictTone(verdict)}>{t(`claims.verdicts.${verdict}`)}</Badge>
            )}
            {line.is_overridden && <Badge tone="accent">{t('claims.overridden')}</Badge>}
            {decidingReasons(line.system_reasons ?? []).map((r) => (
              <Badge key={r} tone={reasonTone(r)}>
                {t(`claims.reasons.${r}`)}
              </Badge>
            ))}
          </div>
        </div>
        {actions.length > 0 && <ActionsMenu actions={actions} trigger="icon" />}
      </div>
      {open && <Why line={line} />}
    </li>
  )
}

/** The figures the verdict stands on, as the sentences an assessor would say. */
function Why({ line }: { line: ClaimInvoiceCoverage }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.language
  const d = line.system_detail
  const n = (v: number | null) => (v === null ? EM_DASH : formatAmount(Number(v), locale))
  return (
    <div className="mt-3 space-y-3 rounded-xl bg-slate-50 p-4 text-small text-slate-700">
      <p>{t('claims.line.split', { amount: n(line.amount), paid: n(line.paid_amount), disputed: n(line.disputed_amount) })}</p>
      {!d ? (
        <p className="text-slate-600">{t('claims.notVerifiedYet')}</p>
      ) : d.cap === null ? (
        <p>{t('claims.line.noCap')}</p>
      ) : (
        <div>
          <p className="font-semibold text-slate-900">
            {t(d.basis === 'discretionary' ? 'claims.line.dlAtShipment' : 'claims.line.limitAtShipment')}: {n(d.cap)}{' '}
            {line.currency_code}
          </p>
          <p>
            {t('claims.line.balance', { before: n(d.balance_before), amount: n(line.claimable_amount), cap: n(d.cap) })}
          </p>
          {d.decision_id && d.decision_valid_from && (
            <p>
              {t('claims.line.limitValid', {
                from: formatDate(d.decision_valid_from, locale),
                to: d.decision_valid_until ? formatDate(d.decision_valid_until, locale) : t('claims.line.open'),
              })}
            </p>
          )}
        </div>
      )}
      {d && (
        <p>
          {t('claims.detail.paymentTerms')}: {d.payment_terms_days ?? EM_DASH} / {d.max_payment_terms_days ?? EM_DASH}
        </p>
      )}
      {line.is_overridden && (
        <div className="border-t border-slate-200 pt-3">
          <p>
            {t('claims.detail.systemSaid')}: {t(`claims.verdicts.${line.system_verdict ?? 'not_covered'}`)} ·{' '}
            {n(line.system_covered_amount)} {line.currency_code}
          </p>
          <p className="wrap-anywhere">
            {t('claims.detail.overrideJustification')}: {line.override_justification}
          </p>
        </div>
      )}
    </div>
  )
}

function Facts({ claim }: { claim: Claim }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.language
  const money = (value: number | null) =>
    value === null ? EM_DASH : `${formatAmount(Number(value), locale)} ${claim.currency_code}`
  const days = (value: number) => t('policies.terms.days', { count: value })
  return (
    <Card className="p-5">
      <SectionTitle className="mb-3">{t('claims.facts.title')}</SectionTitle>
      <DescriptionList
        columns={2}
        items={[
          {
            label: t('claims.fields.cause'),
            value: (
              <>
                {t(`claims.causes.${claim.cause_of_loss}`)}
                {claim.insolvency_reference && (
                  <span className="block text-caption font-normal text-slate-500">{claim.insolvency_reference}</span>
                )}
              </>
            ),
          },
          { label: t('claims.fields.insuredPercentage'), value: `${claim.insured_percentage}%` },
          { label: t('claims.fields.filedAt'), value: claim.filed_at ? formatMoment(claim.filed_at, locale) : EM_DASH },
          { label: t('claims.fields.nql'), value: money(claim.nql_amount) },
          { label: t('claims.fields.maxPaymentTermsShort'), value: days(claim.max_payment_terms_days) },
          { label: t('claims.fields.deductible'), value: money(claim.deductible_each_loss) },
          { label: t('claims.fields.waitingPeriodShort'), value: days(claim.waiting_period_days) },
          { label: t('claims.fields.aggregateFirstLoss'), value: money(claim.aggregate_first_loss) },
          {
            label: t('claims.fields.eligibleFrom'),
            value: claim.eligible_from ? formatDate(claim.eligible_from, locale) : t('claims.waitingPeriodWaived'),
          },
          { label: t('claims.fields.maxLiability'), value: money(claim.max_liability_amount) },
        ]}
      />
    </Card>
  )
}
