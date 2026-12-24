/**
 * The assessor's view of a claim — pure module: the checks a claim stands on,
 * in the order they are judged, the stage it is at, and what a refusal or a
 * request for information may say with one press.
 *
 * Nothing here decides anything. Coverage, the threshold and the indemnity are
 * the database's (0033, 0037), and this reads its answers.
 */

import { requiredDocuments } from './documents'
import { BREACH_REASONS, coverageTotals, noaWarning } from './coverage'
import type { Claim, ClaimDocumentType, ClaimInvoiceCoverage, ClaimStatus, CoverageReason, IndemnityTrace } from './types'

/** `todo` = cannot be judged yet, `fail` = takes cover away or bars filing. */
export type CheckState = 'ok' | 'warn' | 'fail' | 'todo'
export const CHECK_KEYS = ['notification', 'waiting', 'documents', 'coverage', 'dispute', 'threshold', 'override'] as const
export type CheckKey = (typeof CHECK_KEYS)[number]

export interface ClaimCheck {
  key: CheckKey
  state: CheckState
  /** Which sentence of `claims.checks.<key>` says it. */
  say: string
  /** Figures of the sentence, unformatted. */
  days?: number
  date?: string
  amount?: number
  of?: number
  count?: number
  documents?: ClaimDocumentType[]
}

export interface AssessmentFacts {
  claim: Pick<
    Claim,
    'cause_of_loss' | 'overdue_notification_id' | 'noa_reported_late' | 'noa_days_late' | 'eligible_from' | 'filed_at'
  >
  lines: readonly ClaimInvoiceCoverage[]
  /** null while it loads: the check waits rather than guesses. */
  missing: readonly ClaimDocumentType[] | null
  trace: Pick<IndemnityTrace, 'covered_amount' | 'nql_amount' | 'nql_met'> | null
  /** YYYY-MM-DD */
  today: string
}

export function claimChecks({ claim, lines, missing, trace, today }: AssessmentFacts): ClaimCheck[] {
  const out: ClaimCheck[] = []

  const noa = noaWarning(claim)
  out.push(
    noa
      ? { key: 'notification', state: 'fail', say: noa.key, days: noa.days }
      : { key: 'notification', state: 'ok', say: claim.overdue_notification_id ? 'inTime' : 'notNeeded' },
  )

  // Judged on the day it was filed; a draft on today.
  const judged = (claim.filed_at ?? today).slice(0, 10)
  out.push(
    claim.eligible_from === null
      ? { key: 'waiting', state: 'ok', say: 'waived' }
      : claim.eligible_from <= judged
        ? { key: 'waiting', state: 'ok', say: 'over', date: claim.eligible_from }
        : { key: 'waiting', state: 'fail', say: 'running', date: claim.eligible_from },
  )

  out.push(
    missing === null
      ? { key: 'documents', state: 'todo', say: 'unknown' }
      : missing.length > 0
        ? { key: 'documents', state: 'fail', say: 'missing', documents: [...missing] }
        : { key: 'documents', state: 'ok', say: 'complete', count: requiredDocuments(claim.cause_of_loss).length },
  )

  const totals = coverageTotals(lines)
  const unverified = lines.filter((l) => l.effective_verdict === null).length
  const figures = { amount: totals.covered, of: totals.claimable }
  out.push(
    lines.length === 0
      ? { key: 'coverage', state: 'todo', say: 'noInvoices' }
      : unverified > 0
        ? { key: 'coverage', state: 'todo', say: 'unverified', count: unverified }
        : totals.covered <= 0
          ? { key: 'coverage', state: 'fail', say: 'none' }
          : totals.uncovered > 0
            ? { key: 'coverage', state: 'warn', say: 'partial', ...figures }
            : { key: 'coverage', state: 'ok', say: 'full', ...figures },
  )

  const disputed = lines.reduce((sum, l) => sum + Number(l.disputed_amount), 0)
  if (disputed > 0) out.push({ key: 'dispute', state: 'warn', say: 'disputed', amount: disputed })

  // The threshold only means something once there is a covered loss to test.
  if (trace && unverified === 0 && Number(trace.nql_amount) > 0 && Number(trace.covered_amount) > 0) {
    out.push({
      key: 'threshold',
      state: trace.nql_met ? 'ok' : 'fail',
      say: trace.nql_met ? 'met' : 'below',
      amount: Number(trace.covered_amount),
      of: Number(trace.nql_amount),
    })
  }

  if (totals.overridden > 0) out.push({ key: 'override', state: 'warn', say: 'changed', count: totals.overridden })
  return out
}

/* ------------------------------------------------------------------ */
/* The stage                                                           */
/* ------------------------------------------------------------------ */

export type ClaimStage = 'filing' | 'assessment' | 'decision' | 'settlement' | 'closed'

/** The road this claim is on and where it stands. A refused or withdrawn
 * claim has no payment ahead of it, so none is drawn. `current` past the last
 * step = all of them are behind. */
export function claimStages(claim: { status: ClaimStatus; approved_indemnity: number | null }): {
  steps: ClaimStage[]
  current: number
  attention: boolean
} {
  const { status } = claim
  const refused =
    status === 'declined' || status === 'withdrawn' || (status === 'closed' && claim.approved_indemnity === null)
  const steps: ClaimStage[] = refused
    ? ['filing', 'assessment', 'decision', 'closed']
    : ['filing', 'assessment', 'decision', 'settlement', 'closed']
  const at: Record<ClaimStatus, ClaimStage | null> = {
    draft: 'filing',
    submitted: 'assessment',
    under_assessment: 'assessment',
    info_requested: 'assessment',
    approved: 'settlement',
    partially_approved: 'settlement',
    declined: 'closed',
    withdrawn: 'closed',
    paid: 'closed',
    closed: null,
  }
  const stage = at[status]
  return {
    steps,
    current: stage === null ? steps.length : steps.indexOf(stage),
    attention: status === 'info_requested',
  }
}

/* ------------------------------------------------------------------ */
/* What a decision may say with one press                              */
/* ------------------------------------------------------------------ */

/** Grounds for a refusal the claim's own facts support: breaches found on the
 * invoices (each once, in the catalogue's order) and the threshold. The keys
 * are `claims.reasons.*`, `belowNql` is `claims.decide.belowNql`. */
export function declineGrounds(
  lines: readonly Pick<ClaimInvoiceCoverage, 'system_reasons'>[],
  checks: readonly ClaimCheck[],
): (CoverageReason | 'belowNql')[] {
  const found = new Set(lines.flatMap((l) => l.system_reasons ?? []))
  const grounds: (CoverageReason | 'belowNql')[] = BREACH_REASONS.filter((r) => found.has(r))
  if (checks.some((c) => c.key === 'threshold' && c.state === 'fail')) grounds.push('belowNql')
  return grounds
}

/** What an assessor usually asks the policyholder for (`claims.decide.ask.*`). */
export const INFO_REQUESTS = ['debtAcknowledgement', 'reconciliation', 'deliveryProof', 'correspondence', 'buyerPayments'] as const

/** Adds a sentence to what is typed, once, on its own line. */
export function withSentence(text: string, sentence: string): string {
  if (text.includes(sentence)) return text
  return text.trim() === '' ? sentence : `${text.trimEnd()}\n${sentence}`
}

/* ------------------------------------------------------------------ */
/* The invoice form                                                    */
/* ------------------------------------------------------------------ */

export interface InvoiceDraft {
  invoice_number: string
  invoice_date: string
  shipment_date: string
  due_date: string
  amount: string
  paid_amount: string
  disputed_amount: string
}

export const INVOICE_TERMS = [30, 60, 90, 120] as const

const DAY = 86_400_000
const ISO = /^\d{4}-\d{2}-\d{2}$/

export function addDays(iso: string, days: number): string {
  return ISO.test(iso) ? new Date(Date.parse(iso) + days * DAY).toISOString().slice(0, 10) : ''
}

/** Days from the invoice to its due date — tci.claim_invoices.payment_terms_days. */
export function termsDays(invoiceDate: string, dueDate: string): number | null {
  if (!ISO.test(invoiceDate) || !ISO.test(dueDate)) return null
  return Math.round((Date.parse(dueDate) - Date.parse(invoiceDate)) / DAY)
}

/** What the figures typed so far amount to; `error` is what
 * tci.save_claim_invoice refuses, `warnings` what coverage will count against
 * the invoice — said while there is still something to correct. */
export function invoiceReading(
  d: InvoiceDraft,
  policy: { max_payment_terms_days: number; inception_date: string; expiry_date: string },
): {
  ready: boolean
  claimable: number
  terms: number | null
  error: 'dates' | 'split' | null
  warnings: ('terms' | 'before' | 'after')[]
} {
  const amount = Number(d.amount || 0)
  const paid = Number(d.paid_amount || 0)
  const disputed = Number(d.disputed_amount || 0)
  const terms = termsDays(d.invoice_date, d.due_date)
  const error = terms !== null && terms < 0 ? 'dates' : amount > 0 && paid + disputed > amount ? 'split' : null
  const warnings: ('terms' | 'before' | 'after')[] = []
  if (terms !== null && terms > policy.max_payment_terms_days) warnings.push('terms')
  if (ISO.test(d.shipment_date)) {
    if (d.shipment_date < policy.inception_date) warnings.push('before')
    if (d.shipment_date > policy.expiry_date) warnings.push('after')
  }
  return {
    ready:
      error === null && d.invoice_number.trim() !== '' && terms !== null && ISO.test(d.shipment_date) && amount > 0,
    claimable: Math.max(amount - paid - disputed, 0),
    terms,
    error,
    warnings,
  }
}

/** The tabs of the claim page. The overview, the invoices and the calculation
 * were three tabs until 2026-12 and are one working screen; links to them
 * still land on it. */
export const CLAIM_TABS = ['assessment', 'documents', 'money', 'history'] as const
export type ClaimTab = (typeof CLAIM_TABS)[number]
export function claimTab(param: string | null): ClaimTab {
  return CLAIM_TABS.find((k) => k === param) ?? 'assessment'
}
