/**
 * The figures each pillar of the scorecard is judged on, shown inside the
 * pillar while it is graded — pure module. Facts only: nothing here suggests
 * a grade, and no function of the database reads them.
 */

import { computeRatios, relativeChange } from '../financials/ratios'
import { annualSeries, equityRatio } from '../report/model'
import type { StatementBundle } from '../types'
import type { Pillar } from './scorecard'

export interface Evidence {
  /** rating.studio.facts.<key> */
  key: string
  value: number | null
  format: 'percent' | 'change' | 'ratio' | 'amount' | 'count' | 'years'
  currency?: string
}

export interface EvidenceFacts {
  statements: readonly StatementBundle[]
  /** Judge on this statement; null = the latest annual one. */
  statementId: string | null
  foundedDate: string | null
  today: string
  openOverdues: number
  allOverdues: number
  claims: number
  revocations: number
}

/** The annual statement the figures come from and the one a year before it
 * in the same currency (null when there is none to compare). */
export function evidenceStatements(
  statements: readonly StatementBundle[],
  statementId: string | null,
): { now: StatementBundle | null; before: StatementBundle | null } {
  const newest = (rows: readonly StatementBundle[]) =>
    [...rows].sort((a, b) => b.period_end_date.localeCompare(a.period_end_date))[0]
  const picked =
    statements.find((s) => s.id === statementId) ??
    newest(statements.filter((s) => s.statement_kind === 'annual'))
  if (!picked) return { now: null, before: null }
  const series = annualSeries([...statements], picked.report_type)
  const now = series.find((s) => s.id === picked.id) ?? picked
  const before =
    series.find((s) => s.fiscal_year === now.fiscal_year - 1 && s.currency_code === now.currency_code) ?? null
  return { now, before: now.statement_kind === 'annual' ? before : null }
}

export function pillarEvidence(f: EvidenceFacts): Record<Pillar, Evidence[]> {
  const { now, before } = evidenceStatements(f.statements, f.statementId)
  const ratios = now ? computeRatios(now.statement_kind, now.balance_sheets, now.income_statements) : null
  const revenue = now?.income_statements?.revenue ?? null
  const age = f.foundedDate
    ? Math.floor((Date.parse(f.today) - Date.parse(f.foundedDate)) / (365.2425 * 86_400_000))
    : null
  return {
    general: [
      { key: 'age', value: age !== null && age >= 0 ? age : null, format: 'years' },
      { key: 'revenue', value: revenue, format: 'amount', currency: now?.currency_code },
    ],
    balance_sheet: now
      ? [
          { key: 'equityRatio', value: equityRatio(now), format: 'percent' },
          { key: 'debtToEquity', value: ratios?.debt_to_equity.value ?? null, format: 'ratio' },
          { key: 'currentRatio', value: ratios?.current_ratio.value ?? null, format: 'ratio' },
        ]
      : [],
    profit_loss: now
      ? [
          {
            key: 'revenueChange',
            value: relativeChange(revenue, before?.income_statements?.revenue ?? null),
            format: 'change',
          },
          { key: 'netMargin', value: ratios?.net_margin.value ?? null, format: 'percent' },
          { key: 'interestCover', value: ratios?.interest_coverage.value ?? null, format: 'ratio' },
        ]
      : [],
    payment: [
      { key: 'openOverdues', value: f.openOverdues, format: 'count' },
      { key: 'allOverdues', value: f.allOverdues, format: 'count' },
      { key: 'claims', value: f.claims, format: 'count' },
      { key: 'revocations', value: f.revocations, format: 'count' },
    ],
  }
}
