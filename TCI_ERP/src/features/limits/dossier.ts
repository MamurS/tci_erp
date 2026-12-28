/**
 * The buyer dossier of the decision page: what we already know about the
 * debtor, read as arguments for and against more cover (audit 2026-12). Pure
 * rules over recorded facts — an aid to the decider, never a decision: no
 * function of the database reads them.
 */

import { computeRatios } from '../entities/financials/ratios'
import { annualSeries, equityRatio } from '../entities/report/model'
import type { BuyerDebtSummary } from '../debt/model'
import { DEBT_RULES } from '../debt/model'
import type { Outlook } from '../risk/rules'
import type { ReportType, StatementBundle } from '../entities/types'

/** Thresholds, stated once. Changes between two years are compared only when
 * both statements are in one currency. */
export const DOSSIER_RULES = {
  /** Same age as information gathering's (0067): older financials are stale. */
  staleMonths: 18,
  revenueFallPct: 0.2,
  revenueGrowthPct: 0.1,
  /** Days payable growing by this much: the buyer pays its suppliers later. */
  payablesDaysRise: 15,
  equityStrong: 0.3,
  equityThin: 0.1,
  /** Against the earliest of the years shown, as credit_engine's limit does. */
  profitFallPct: 0.5,
  equityFall: 0.1,
  /** Cash below this share of the debt due within a year. */
  cashToShortDebt: 0.2,
} as const

export interface DossierYear {
  year: number
  currency: string
  revenue: number | null
  netProfit: number | null
  equityRatio: number | null
  payablesDays: number | null
  /** Cash over borrowings due within a year; null without such debt. */
  cashCover: number | null
}

/** Up to three latest annual statements, newest first. The statutory ones,
 * unless only the other kind is held. */
export function dossierYears(statements: readonly StatementBundle[]): DossierYear[] {
  const annual = statements.filter((s) => s.statement_kind === 'annual')
  const latest = [...annual].sort((a, b) => b.period_end_date.localeCompare(a.period_end_date))[0]
  if (!latest) return []
  const type: ReportType = latest.report_type
  return annualSeries([...annual], type)
    .slice(-3)
    .reverse()
    .map((s) => ({
      year: s.fiscal_year,
      currency: s.currency_code,
      revenue: s.income_statements?.revenue ?? null,
      netProfit: s.income_statements?.net_profit ?? null,
      equityRatio: equityRatio(s),
      payablesDays:
        computeRatios('annual', s.balance_sheets, s.income_statements).payables_days?.value ?? null,
      cashCover:
        s.balance_sheets?.cash_and_equivalents != null && (s.balance_sheets.short_term_borrowings ?? 0) > 0
          ? s.balance_sheets.cash_and_equivalents / s.balance_sheets.short_term_borrowings!
          : null,
    }))
}

export interface DossierFacts {
  years: readonly DossierYear[]
  latestPeriodEnd: string | null
  /** The latest statement; null = none held. */
  audited: boolean | null
  freeZone: boolean
  ownersKnown: boolean
  sectorGrade: 'A' | 'B' | 'C' | 'D' | null
  sectorOutlook: Outlook | null
  /** The recommended limit comes from the former method (limitFacts.ts). */
  limitOutdated: boolean
  /** Newest first: the grades given to the buyer. */
  grades: readonly string[]
  openOverdues: readonly { days_past_due: number }[]
  resolvedOverdues: number
  openClaims: number
  closedClaims: number
  /** Revocations by a person or by an overdue notification, on any policy. */
  revocations: number
  debt: Pick<BuyerDebtSummary, 'overLimits' | 'usedPct'>
  /** Both in the request's currency; null when there is none to compare. */
  requested: number | null
  recommended: number | null
  today: string
}

export interface DossierPoint {
  side: 'against' | 'for'
  /** limits.dossier.points.<key> */
  key: string
  params?: Record<string, number>
}

const GRADE_ORDER = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'D']
const gradeRank = (g: string | undefined) => (g ? GRADE_ORDER.indexOf(g.startsWith('D') ? 'D' : g) : -1)

function monthsBetween(from: string, to: string): number {
  const [fy, fm, fd] = from.slice(0, 10).split('-').map(Number)
  const [ty, tm, td] = to.slice(0, 10).split('-').map(Number)
  return (ty - fy) * 12 + (tm - fm) - (td < fd ? 1 : 0)
}

/** Against first — what is paid late weighs more than what is on paper. */
export function dossierPoints(f: DossierFacts): DossierPoint[] {
  const R = DOSSIER_RULES
  const against: DossierPoint[] = []
  const pro: DossierPoint[] = []
  const no = (key: string, params?: DossierPoint['params']) => against.push({ side: 'against', key, params })
  const yes = (key: string, params?: DossierPoint['params']) => pro.push({ side: 'for', key, params })

  if (f.openOverdues.length > 0) {
    no('openOverdues', {
      count: f.openOverdues.length,
      days: Math.max(0, ...f.openOverdues.map((o) => o.days_past_due)),
    })
  }
  if (f.debt.overLimits > 0) no('debtOverLimit', { count: f.debt.overLimits })
  if (f.openClaims > 0) no('openClaims', { count: f.openClaims })
  if (f.closedClaims > 0) no('pastClaims', { count: f.closedClaims })
  if (f.revocations > 0) no('revocations', { count: f.revocations })
  if (f.openOverdues.length === 0 && f.resolvedOverdues > 0) no('pastOverdues', { count: f.resolvedOverdues })
  if (f.openOverdues.length === 0 && f.resolvedOverdues === 0 && f.openClaims === 0 && f.closedClaims === 0) {
    yes('cleanRecord')
  }

  const [now, before] = f.years
  if (!f.latestPeriodEnd) no('noStatements')
  else {
    const months = monthsBetween(f.latestPeriodEnd, f.today)
    if (months > R.staleMonths) no('staleStatements', { months })
    if (f.audited === false) no('unaudited')
  }
  // Three years where held: a fall is not forgotten after one flat year.
  const first = f.years.length > 1 ? f.years[f.years.length - 1] : undefined
  const profitFell =
    now?.netProfit != null && now.netProfit >= 0 && first?.netProfit != null && first.netProfit > 0 &&
    first.currency === now.currency && now.netProfit <= first.netProfit * (1 - R.profitFallPct)
  const equityMelted =
    now?.equityRatio != null && first?.equityRatio != null && first.equityRatio - now.equityRatio >= R.equityFall - 1e-9
  if (now) {
    if (now.netProfit !== null && now.netProfit < 0) no('loss', { year: now.year })
    else if (profitFell && first) {
      no('profitFell', { pct: Math.round((1 - now.netProfit! / first.netProfit!) * 100), year: first.year })
    } else if (f.years.length >= 2 && f.years.every((y) => (y.netProfit ?? -1) > 0)) {
      yes('profitable', { count: f.years.length })
    }
    if (now.equityRatio !== null) {
      const pct = Math.round(now.equityRatio * 100)
      if (now.equityRatio < 0) no('negativeEquity')
      else if (now.equityRatio < R.equityThin) no('thinEquity', { pct })
      else if (equityMelted && first) {
        no('equityMelted', { from: Math.round(first.equityRatio! * 100), to: pct, year: first.year })
      } else if (now.equityRatio >= R.equityStrong) yes('strongEquity', { pct })
    }
    if (now.cashCover !== null && now.cashCover < R.cashToShortDebt) {
      no('cashShort', { pct: Math.round(now.cashCover * 100) })
    }
    if (before && before.year === now.year - 1 && before.currency === now.currency) {
      if (now.revenue !== null && before.revenue !== null && before.revenue > 0) {
        const move = now.revenue / before.revenue - 1
        if (move <= -R.revenueFallPct) no('revenueFell', { pct: Math.round(-move * 100) })
        else if (move >= R.revenueGrowthPct) yes('revenueGrew', { pct: Math.round(move * 100) })
      }
      if (now.payablesDays !== null && before.payablesDays !== null) {
        const rise = Math.round(now.payablesDays - before.payablesDays)
        if (rise >= R.payablesDaysRise) no('paysLater', { days: rise })
      }
    }
  }

  if (f.freeZone && !f.ownersKnown) no('freeZone')
  if (f.sectorGrade === 'C' || f.sectorGrade === 'D') no(f.sectorGrade === 'D' ? 'sectorD' : 'sectorC')
  if (f.sectorOutlook === 'negative') no('sectorOutlook')

  const [grade, previous] = f.grades.map(gradeRank)
  if (grade === undefined) no('unrated')
  else if (previous !== undefined && grade >= 0 && previous >= 0) {
    if (grade > previous) no('downgraded')
    else if (grade < previous) yes('upgraded')
  }

  if (f.debt.overLimits === 0 && f.debt.usedPct !== null && f.debt.usedPct < DEBT_RULES.low * 100) {
    no('limitUnused', { pct: f.debt.usedPct })
  }
  // A limit of the former method supports nothing until it is recalculated.
  if (f.limitOutdated) no('oldLimit')
  if (f.requested !== null && f.recommended !== null) {
    if (f.requested > f.recommended) no('aboveRecommended')
    else if (!f.limitOutdated) yes('withinRecommended')
  }
  return [...against, ...pro]
}
