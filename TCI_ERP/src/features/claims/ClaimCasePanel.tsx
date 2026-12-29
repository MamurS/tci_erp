/** The case panel beside every tab of a claim: the figure the file comes to,
 * how it is derived, and the moves open now. It reads the database's trace —
 * live until the claim is decided, frozen after. */

import { ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge, Button, Callout, Card, Meter, SectionTitle } from '../../components/ui'
import { todayIso } from '../../components/ui/dateEntry'
import { formatAmount, formatDate } from '../../lib/format'
import type { UserRole } from '../../lib/roles'
import { useClaimPayee } from '../parties/api'
import { PaymentGate } from '../permits/PaymentGate'
import { ClaimActionModal } from './ClaimActionModal'
import { PaymentModal } from './ClaimMoneyModals'
import { useClaimPosition } from './api'
import { declineGrounds } from './assessment'
import type { ClaimCheck } from './assessment'
import { isDestructive, mayApprove, nextStep, offeredTransitions } from './machine'
import type { ClaimStep } from './machine'
import type { Claim, ClaimDocumentType, ClaimInvoiceCoverage, IndemnityTrace } from './types'

export function ClaimCasePanel({
  claim,
  roles,
  live,
  lines,
  checks,
  missing,
}: {
  claim: Claim
  roles: readonly UserRole[]
  live: IndemnityTrace | null
  lines: readonly ClaimInvoiceCoverage[]
  checks: readonly ClaimCheck[]
  missing: readonly ClaimDocumentType[]
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.language
  const { data: position } = useClaimPosition(claim.id)
  const [step, setStep] = useState<ClaimStep | null>(null)
  const [paying, setPaying] = useState<{ fixed: number | null } | null>(null)

  const frozen = claim.indemnity_trace
  // Lines nobody verified yet have no covered amount: no figure, not a zero.
  const judged = lines.length > 0 && lines.every((l) => l.effective_verdict !== null)
  const trace = frozen ?? (judged ? live : null)
  const money = (v: number) => `${formatAmount(Number(v), locale)} ${claim.currency_code}`

  const moves = offeredTransitions(roles, claim.status)
  const approvable = mayApprove(roles, claim.status)
  const payable = Number(trace?.payable ?? 0)
  const next = nextStep(claim.status)
  const primary = next === 'approve' ? (approvable ? next : null) : next && moves.includes(next) ? next : null
  const others = moves.filter((m) => m !== primary).sort((a, b) => Number(isDestructive(a)) - Number(isDestructive(b)))

  const approved = Number(position?.approved_indemnity ?? 0)
  const { data: due } = useClaimPayee(claim.id, todayIso())
  const paid = Number(position?.paid_total ?? 0)
  const owed = Number(position?.outstanding_indemnity ?? 0)
  const settling = frozen !== null && approved > 0
  const canPay = roles.includes('claims') && settling && owed > 0 && claim.status !== 'closed'

  return (
    <Card className="p-5" data-claim-case>
      <SectionTitle
        className="mb-3"
        actions={
          trace && (
            <Badge tone={frozen ? 'accent' : 'neutral'}>
              {t(frozen ? 'claims.indemnity.frozen' : 'claims.indemnity.live')}
            </Badge>
          )
        }
      >
        {t('claims.decide.title')}
      </SectionTitle>

      <p className="text-caption text-slate-500">
        {t(frozen ? 'claims.fields.indemnity' : 'claims.indemnity.payableEstimate')}
      </p>
      <p
        className={`font-display leading-tight font-semibold tabular-nums ${trace === null ? 'text-title' : 'text-display wrap-anywhere'} ${
          trace === null ? 'text-slate-500' : payable > 0 ? 'text-accent-700' : 'text-danger-700'
        }`}
      >
        {trace === null ? t('claims.indemnityPending') : money(payable)}
      </p>
      <p className="text-small text-slate-600">
        {t('claims.indemnity.ofClaimed', { amount: money(claim.claimed_amount) })}
      </p>

      {trace && <Waterfall trace={trace} claim={claim} />}
      {frozen && live && judged && Number(live.payable) !== payable && (
        <details className="group mt-3 text-small">
          <summary className="flex min-h-6 cursor-pointer list-none items-center gap-1 text-accent-600 [&::-webkit-details-marker]:hidden">
            <ChevronRight className="size-4 transition-transform group-open:rotate-90" aria-hidden />
            {t('claims.indemnity.liveTitle')}
          </summary>
          <p className="mt-1 font-semibold tabular-nums">{money(live.payable)}</p>
          <p className="text-caption text-slate-500">{t('claims.indemnity.liveExplain')}</p>
        </details>
      )}

      {settling && (
        <div className="mt-5 border-t border-slate-100 pt-4">
          <Meter
            label={t('claims.money.paid')}
            value={paid}
            cap={approved}
            tone="ok"
            figure={t('claims.money.paidOf', { paid: formatAmount(paid, locale), approved: money(approved) })}
            note={owed > 0 ? t('claims.money.rest', { amount: money(owed) }) : t('claims.money.allPaid')}
          />
          {due?.payee_name && owed > 0 && (
            <p className="mt-2 text-small text-slate-700">{t('claims.payee.to', { name: due.payee_name })}</p>
          )}
        </div>
      )}

      {claim.assessed_at && (
        <div className="mt-4 border-t border-slate-100 pt-4 text-small">
          <p className="text-caption text-slate-500">
            {t('claims.fields.assessedAt')}: {formatDate(claim.assessed_at, locale)}
          </p>
          {claim.decision_reason && (
            <p className="mt-1 whitespace-pre-line text-slate-800 wrap-anywhere">{claim.decision_reason}</p>
          )}
        </div>
      )}

      {(primary || others.length > 0 || canPay) && (
        <div className="mt-5 flex flex-col gap-2">
          {primary === 'approve' && trace && payable <= 0 && (
            <Callout tone="neg" title={t('claims.decide.nothing')} />
          )}
          {canPay && (
            <PaymentGate target={{ claimId: claim.id }} name={claim.policyholder_name} owed={owed} currency={claim.currency_code}>
              {(fixed) => <Button onClick={() => setPaying({ fixed })}>{t('claims.actions.recordPayment')}</Button>}
            </PaymentGate>
          )}
          {primary && (
            <Button
              variant={canPay ? 'secondary' : 'primary'}
              disabled={primary === 'approve' && payable <= 0}
              onClick={() => setStep(primary)}
            >
              {primary === 'approve' && payable > 0
                ? t(trace?.fully_covered ? 'claims.decide.doApprove' : 'claims.decide.doPartial', {
                    amount: money(payable),
                  })
                : t(`claims.actions.${primary}`)}
            </Button>
          )}
          {others.map((to) => (
            <Button
              key={to}
              variant="secondary"
              className={isDestructive(to) ? 'text-danger-700' : ''}
              onClick={() => setStep(to)}
            >
              {t(`claims.actions.${to}`)}
            </Button>
          ))}
        </div>
      )}

      {step && (
        <ClaimActionModal
          claim={claim}
          step={step}
          trace={trace}
          missing={missing}
          grounds={declineGrounds(lines, checks)}
          onClose={() => setStep(null)}
        />
      )}
      {paying && <PaymentModal claim={claim} owed={owed} fixed={paying.fixed} onClose={() => setPaying(null)} />}
    </Card>
  )
}

/** Claimed → what is paid, one bar per step that changed the figure; the
 * steps that changed nothing are named in one line under it. */
function Waterfall({ trace, claim }: { trace: IndemnityTrace; claim: Claim }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.language
  const money = (v: unknown) => `${formatAmount(Number(v ?? 0), locale)} ${claim.currency_code}`
  const whole = Math.max(Number(trace.claimed_amount), 1)

  const rows: { key: string; label: string; note?: string; amount: number; failed?: boolean }[] = []
  const idle: string[] = []
  for (const step of trace.steps) {
    const name = step.key.replace('claims.indemnity.step.', '')
    const d = step.detail as Record<string, unknown>
    const row = { key: name, label: t(step.key), amount: Number(step.amount) }
    if (name === 'coveredDebt') rows.push(row)
    else if (name === 'insuredPercentage') {
      const list = Array.isArray(d.insured_percentages) ? d.insured_percentages : []
      rows.push({
        ...row,
        // A claim over an endorsement (0102): each shipment keeps its percentage.
        note:
          list.length > 1
            ? t('claims.indemnity.percentagesByShipment', { list: list.map((p) => `${String(p)}%`).join(' / ') })
            : `× ${String(d.insured_percentage)}%`,
      })
    } else if (name === 'nqlThreshold') {
      if (d.met === false)
        rows.push({
          ...row,
          failed: true,
          note: t('claims.indemnity.nqlNotMet', { threshold: money(d.nql_amount) }),
        })
      else if (Number(d.nql_amount ?? 0) > 0) idle.push(t('claims.indemnity.short.nqlThreshold'))
    } else if (name === 'maxLiability') {
      if (d.capped) rows.push({ ...row, note: t('claims.indemnity.cappedAt', { amount: money(d.available) }) })
      else idle.push(t('claims.indemnity.short.maxLiability'))
    } else if (Number(d.applied ?? 0) > 0) {
      const consumed = Number(d.already_consumed ?? 0)
      rows.push({
        ...row,
        note: [
          `− ${money(d.applied)}`,
          consumed > 0 ? t('claims.indemnity.aflConsumed', { amount: money(consumed) }) : null,
        ]
          .filter(Boolean)
          .join(' · '),
      })
    } else idle.push(t(`claims.indemnity.short.${name}`))
  }

  return (
    <div className="mt-4 border-t border-slate-100 pt-4">
      <ol className="space-y-3" aria-label={t('claims.indemnity.title')}>
        {rows.map((r) => (
          <li key={r.key} className="text-small">
            <span className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="min-w-0 text-slate-700">{r.label}</span>
              <span className={`font-semibold tabular-nums ${r.failed ? 'text-danger-700' : 'text-slate-800'}`}>
                {money(r.amount)}
              </span>
            </span>
            <span aria-hidden className="mt-1 block h-1.5 overflow-hidden rounded-full bg-slate-100">
              <span
                className={`block h-full rounded-full ${r.failed ? 'bg-danger-500' : 'bg-accent-500'}`}
                style={{ width: `${Math.min(Math.max(r.amount / whole, 0), 1) * 100}%` }}
              />
            </span>
            {r.note && <span className="mt-1 block text-caption text-slate-500">{r.note}</span>}
          </li>
        ))}
      </ol>
      {idle.length > 0 && (
        <p className="mt-3 text-caption text-slate-500">
          {t('claims.indemnity.notApplied', { list: idle.join(', ') })}
        </p>
      )}
      {!trace.fully_covered && Number(trace.uncovered_amount) > 0 && (
        <p className="mt-3 text-caption text-slate-600">
          {t('claims.indemnity.partialNote', { amount: money(trace.uncovered_amount) })}
        </p>
      )}
    </div>
  )
}
