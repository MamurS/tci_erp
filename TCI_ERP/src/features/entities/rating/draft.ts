/**
 * The rating form filled in before it is opened (owner, 2026-12-31) — pure
 * module. A draft the analyst corrects and sends, or clears: the engine's
 * reading of each pillar, else the buyer's last scorecard, and for payment
 * our own record; the reason follows from the figures and never contradicts
 * the grade. Nothing here is recorded or read by the database.
 */

import { GRADE_CODES } from '../../../lib/gradeCatalogue'
import type { Evidence } from './evidence'
import { PILLAR_REASONS, PILLARS, rebalance } from './scorecard'
import type { Pillar, PillarInput, StoredScorecard, Weights } from './scorecard'

/** Thresholds of the drafted reasons; equity and revenue as the dossier's. */
export const DRAFT_RULES = {
  equityThin: 0.1,
  equityStrong: 0.3,
  leverageHigh: 3,
  leverageLow: 0.5,
  liquidityTight: 1,
  liquidityStrong: 2,
  revenueFall: -0.2,
  revenueGrowth: 0.1,
  marginSolid: 0.05,
  coverWeak: 1.5,
  coverStrong: 5,
  yearsShort: 3,
  yearsLong: 10,
  /** Our own record read as a grade: claims, an open overdue account, one
   * paid since, and cover held with nothing late. */
  paymentClaims: 'D1',
  paymentOpenOverdue: 'C2',
  paymentPastOverdue: 'C1',
  paymentClean: 'B1',
} as const

export type DraftSource = 'engine' | 'previous' | 'record'

export interface RatingDraftFacts {
  evidence: Record<Pillar, Evidence[]>
  /** The engine's grade per pillar (scorecard.ts engineSuggestions). */
  engine: Partial<Record<Pillar, string>>
  previous: Pick<StoredScorecard, 'pillars'> | null
  /** Overdues and claims were read, and the buyer has been under cover. */
  recordKnown: boolean
  everCovered: boolean
  staleStatements: boolean
  sectorGrade: 'A' | 'B' | 'C' | 'D' | null
}

export type DraftSources = Partial<Record<Pillar, DraftSource>>

const place = (grade: string) => (GRADE_CODES as readonly string[]).indexOf(grade) + 1

function facts(evidence: Evidence[]): (key: string) => number | null {
  return (key) => evidence.find((e) => e.key === key)?.value ?? null
}

/** Reasons the figures support, the weightiest first on each side. */
function supported(pillar: Pillar, f: RatingDraftFacts): { neg: string[]; pos: string[]; neutral: string } {
  const R = DRAFT_RULES
  const of = facts(f.evidence[pillar])
  const neg: string[] = []
  const pos: string[] = []
  const say = (list: string[], when: boolean, code: string) => when && list.push(code)
  const below = (key: string, limit: number) => (of(key) ?? Infinity) < limit
  const from = (key: string, limit: number) => (of(key) ?? -Infinity) >= limit
  if (pillar === 'balance_sheet') {
    say(neg, below('equityRatio', 0), 'negative_equity')
    say(neg, below('equityRatio', R.equityThin), 'thin_equity')
    say(neg, from('debtToEquity', R.leverageHigh), 'high_leverage')
    say(neg, below('currentRatio', R.liquidityTight), 'tight_liquidity')
    say(pos, from('equityRatio', R.equityStrong), 'strong_equity_base')
    // A negative ratio is negative equity, not low debt.
    say(pos, from('debtToEquity', 0) && below('debtToEquity', R.leverageLow), 'low_leverage')
    say(pos, from('currentRatio', R.liquidityStrong), 'strong_liquidity')
    return { neg, pos, neutral: f.staleStatements ? 'outdated_statements' : 'in_line_with_peers' }
  }
  if (pillar === 'profit_loss') {
    say(neg, below('netMargin', 0), 'loss_making')
    say(neg, (of('revenueChange') ?? 0) <= R.revenueFall, 'revenue_decline')
    say(neg, below('interestCover', R.coverWeak), 'weak_interest_cover')
    say(pos, from('netMargin', R.marginSolid), 'solid_profitability')
    say(pos, from('revenueChange', R.revenueGrowth), 'revenue_growth')
    say(pos, from('interestCover', R.coverStrong), 'strong_interest_cover')
    return { neg, pos, neutral: 'in_line_with_peers' }
  }
  if (pillar === 'payment') {
    say(neg, from('claims', 1), 'claims_history')
    say(neg, from('allOverdues', 1), 'overdue_notifications')
    say(pos, neg.length === 0, 'no_negative_experience')
    return { neg, pos, neutral: 'limited_payment_experience' }
  }
  say(neg, below('age', R.yearsShort), 'short_track_record')
  say(neg, f.sectorGrade === 'C' || f.sectorGrade === 'D', 'difficult_sector_or_country')
  say(pos, from('age', R.yearsLong), 'long_track_record')
  return { neg, pos, neutral: 'in_line_with_peers' }
}

/** The reason that goes with a grade: a weak one is never explained by a
 * strength, a good one never by a weakness. */
export function draftReason(pillar: Pillar, grade: string, f: RatingDraftFacts): string {
  const { neg, pos, neutral } = supported(pillar, f)
  const at = place(grade)
  if (at >= 6) return neg[0] ?? neutral
  if (at <= 4) return pos[0] ?? neutral
  return neg[0] ?? pos[0] ?? neutral
}

function paymentGrade(f: RatingDraftFacts): string | null {
  if (!f.recordKnown) return null
  const of = facts(f.evidence.payment)
  if ((of('claims') ?? 0) > 0) return DRAFT_RULES.paymentClaims
  if ((of('openOverdues') ?? 0) > 0) return DRAFT_RULES.paymentOpenOverdue
  if ((of('allOverdues') ?? 0) > 0) return DRAFT_RULES.paymentPastOverdue
  return f.everCovered ? DRAFT_RULES.paymentClean : null
}

export function ratingDraft(
  defaults: Weights,
  f: RatingDraftFacts,
  /** The words of a pillar's comment, from its figures. */
  comment: (pillar: Pillar) => string,
): { pillars: PillarInput[]; sources: DraftSources } {
  const sources: DraftSources = {}
  const rows = PILLARS.map((pillar) => {
    const before = f.previous?.pillars.find((p) => p.pillar === pillar && p.grade !== null) ?? null
    const own = pillar === 'payment' ? paymentGrade(f) : null
    const grade = own ?? f.engine[pillar] ?? before?.grade ?? null
    if (grade === null) return { pillar, grade, reason: null, comment: '' }
    const source: DraftSource = own ? 'record' : f.engine[pillar] ? 'engine' : 'previous'
    sources[pillar] = source
    const kept = source === 'previous' && PILLAR_REASONS[pillar].some((r) => r.code === before?.reason && r.polarity !== 'na')
    return {
      pillar,
      grade,
      reason: kept ? (before?.reason ?? null) : draftReason(pillar, grade, f),
      comment: (kept && before?.comment ? before.comment : comment(pillar)).slice(0, 500),
    }
  })
  const weights = rebalance(defaults, rows.filter((r) => r.grade !== null).map((r) => r.pillar))
  return { pillars: rows.map((r) => ({ ...r, weight: weights[r.pillar] })), sources }
}
