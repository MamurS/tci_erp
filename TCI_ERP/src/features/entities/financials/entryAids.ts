/** What the entry form shows beside the figures: the previous period, the
 * totals the form can add up itself, and where the entry stands. Pure. */

import type { StatementBundle, StatementUnit } from '../types'
import type { TemplateRules } from './mapping'

const UNIT: Record<StatementUnit, number> = { units: 1, thousands: 1_000, millions: 1_000_000 }

/** From one statement's unit to another's. */
export function unitFactor(from: StatementUnit, to: StatementUnit): number {
  return UNIT[from] / UNIT[to]
}

/** The latest statement of the same kind, currency and basis (and national
 * form) for an earlier period — or null: figures of another currency or form
 * are not beside these ones. */
export function previousStatement(
  statements: readonly StatementBundle[],
  now: { id?: string; kind: string; year: number; quarter: number | null; currency: string; basis: string; frameworkCode?: string },
  frameworkOf: (templateId: string) => string | undefined,
): StatementBundle | null {
  const order = (y: number, q: number | null) => y * 10 + (q ?? 5)
  const at = order(now.year, now.quarter)
  return (
    statements
      .filter(
        (s) =>
          s.id !== now.id &&
          s.statement_kind === now.kind &&
          s.currency_code === now.currency &&
          s.accounting_basis === now.basis &&
          order(s.fiscal_year, s.fiscal_quarter) < at &&
          (now.basis !== 'local' || (s.template_id !== null && frameworkOf(s.template_id) === now.frameworkCode)),
      )
      .sort((a, b) => order(b.fiscal_year, b.fiscal_quarter) - order(a.fiscal_year, a.fiscal_quarter))[0] ?? null
  )
}

/** The form's own totals where none was typed; a typed one is never touched. */
export function fillTotals(rules: TemplateRules, values: Readonly<Record<string, number | null>>): Record<string, number> {
  const all: Record<string, number | null> = { ...values }
  const filled: Record<string, number> = {}
  // A total of totals needs the ones below it first, whatever their order.
  for (let pass = 0; pass < 6; pass++) {
    let moved = false
    for (const [code, formula] of Object.entries(rules.formulas)) {
      if (all[code] !== null && all[code] !== undefined) continue
      // …so one of its parts that is itself an empty total is waited for.
      const parts = [...formula.plus, ...formula.minus]
      const waits = pass < 5 && parts.some((c) => rules.formulas[c] && (all[c] ?? null) === null && hasFigure(rules, all, c))
      if (waits || !parts.some((c) => (all[c] ?? null) !== null)) continue
      const sum = (codes: string[]) => codes.reduce((s, c) => s + (all[c] ?? 0), 0)
      const total = Math.round((sum(formula.plus) - sum(formula.minus)) * 100) / 100
      all[code] = total
      filled[code] = total
      moved = true
    }
    if (!moved && pass > 0) break
  }
  return filled
}

function hasFigure(rules: TemplateRules, values: Record<string, number | null>, code: string, depth = 0): boolean {
  if ((values[code] ?? null) !== null) return true
  const f = rules.formulas[code]
  return Boolean(f) && depth < 8 && [...f!.plus, ...f!.minus].some((c) => hasFigure(rules, values, c, depth + 1))
}

/** The IFRS form's own arithmetic, in the shape a national form carries as data.
 * Expenses are typed positive. */
export const IFRS_RULES: TemplateRules = {
  crosschecks: {},
  formulas: {
    total_non_current_assets: {
      plus: ['property_plant_equipment', 'intangible_assets', 'goodwill', 'investment_property', 'long_term_investments', 'deferred_tax_assets', 'other_non_current_assets'],
      minus: [],
    },
    total_current_assets: {
      plus: ['inventories', 'trade_receivables', 'other_receivables', 'short_term_investments', 'cash_and_equivalents', 'other_current_assets'],
      minus: [],
    },
    total_assets: { plus: ['total_non_current_assets', 'total_current_assets'], minus: [] },
    total_equity: { plus: ['share_capital', 'retained_earnings', 'other_reserves', 'non_controlling_interests'], minus: [] },
    total_non_current_liabilities: {
      plus: ['long_term_borrowings', 'deferred_tax_liabilities', 'long_term_provisions', 'other_non_current_liabilities'],
      minus: [],
    },
    total_current_liabilities: {
      plus: ['short_term_borrowings', 'trade_payables', 'other_payables', 'current_tax_liabilities', 'short_term_provisions', 'other_current_liabilities'],
      minus: [],
    },
    total_liabilities: { plus: ['total_non_current_liabilities', 'total_current_liabilities'], minus: [] },
    total_equity_and_liabilities: { plus: ['total_equity', 'total_liabilities'], minus: [] },
    gross_profit: { plus: ['revenue'], minus: ['cost_of_sales'] },
    operating_profit: {
      plus: ['gross_profit', 'other_operating_income'],
      minus: ['distribution_expenses', 'administrative_expenses', 'other_operating_expenses'],
    },
    profit_before_tax: { plus: ['operating_profit', 'finance_income', 'other_non_operating'], minus: ['finance_costs'] },
    net_profit: { plus: ['profit_before_tax'], minus: ['income_tax'] },
  },
}

/** The IFRS lines subtracted on the form: brackets there are not a minus. */
export const IFRS_DEDUCTIONS: ReadonlySet<string> = new Set([
  'cost_of_sales', 'distribution_expenses', 'administrative_expenses', 'other_operating_expenses', 'finance_costs', 'income_tax',
])

export interface EntrySummary {
  filled: number
  lines: number
  assets: number | null
  funding: number | null
  revenue: number | null
  netProfit: number | null
  warnings: number
}

/** Both sides are in: equal within a unit of rounding, or not. null — too early to say. */
export function balances(s: Pick<EntrySummary, 'assets' | 'funding'>): boolean | null {
  return s.assets === null || s.funding === null ? null : Math.abs(s.assets - s.funding) <= 1
}
