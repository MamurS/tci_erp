/**
 * «Ранние сигналы» (0132): what got worse at a buyer we already cover, before
 * it becomes an overdue account or a claim. The database finds and weighs the
 * signals; here are their order, their words' parameters and where each leads.
 */

import { hasRole } from '../../../lib/roles'
import type { UserRole } from '../../../lib/roles'

export const SIGNAL_KEYS = [
  'overdue_open',
  'claim_open',
  'overdue_repeat',
  'overdue_declared',
  'debt_over_limit',
  'negative_equity',
  'loss',
  'equity_fell',
  'revenue_fell',
  'pays_later',
  'statements_old',
  'rated_d',
  'downgraded',
  'sanctions_match',
  'group_trouble',
  'sector_down',
  'country_worse',
  'demand',
] as const
export type SignalKey = (typeof SIGNAL_KEYS)[number]

export const SIGNAL_LEVELS = ['act', 'watch', 'note'] as const
export type SignalLevel = (typeof SIGNAL_LEVELS)[number]
export const LEVEL_TONE = { act: 'neg', watch: 'warn', note: 'neutral' } as const

export const OUTCOMES = ['keep', 'watch', 'cut'] as const
export type Outcome = (typeof OUTCOMES)[number]

export interface Signal {
  key: SignalKey
  weight: number
  since: string | null
  marks: string[]
  params: Record<string, unknown>
  new: boolean
}

export interface WatchedBuyer {
  entity_id: string
  name: string
  country_code: string
  grade: string | null
  limits_count: number
  policyholders_count: number
  exposure_uzs: number
  missing_rates: number
  level: SignalLevel
  is_new: boolean
  since: string | null
  signals: Signal[]
  last_review: {
    outcome: Outcome
    note: string
    next_on: string | null
    at: string
    by: string
    by_name: string | null
  } | null
}

export type SignalFilter = 'all' | 'new' | SignalLevel

/** The credit underwriter answers; the analyst and admin read. */
export const mayAnswer = (roles: readonly UserRole[]) => hasRole(roles, 'credit_underwriter')

/** Unanswered first, then by urgency, then by what is at stake. */
export function sortWatched(rows: readonly WatchedBuyer[]): WatchedBuyer[] {
  return [...rows].sort(
    (a, b) =>
      Number(awaits(b)) - Number(awaits(a)) ||
      SIGNAL_LEVELS.indexOf(a.level) - SIGNAL_LEVELS.indexOf(b.level) ||
      b.exposure_uzs - a.exposure_uzs ||
      a.name.localeCompare(b.name),
  )
}

/** «К сведению» asks for no answer, so it is never counted as waiting. */
export const awaits = (r: Pick<WatchedBuyer, 'is_new' | 'level'>) => r.is_new && r.level !== 'note'

export function matchesFilter(r: WatchedBuyer, filter: SignalFilter): boolean {
  if (filter === 'all') return true
  return filter === 'new' ? awaits(r) : r.level === filter
}

export function countByFilter(rows: readonly WatchedBuyer[]): Record<SignalFilter, number> {
  const count = (f: SignalFilter) => rows.filter((r) => matchesFilter(r, f)).length
  return { all: rows.length, new: count('new'), act: count('act'), watch: count('watch'), note: count('note') }
}

/** Every fact shown, sent back with the answer: one that appeared meanwhile
 * is refused as not seen. */
export const seenMarks = (r: Pick<WatchedBuyer, 'signals'>) => r.signals.flatMap((s) => s.marks)

/** Where the fact behind a signal can be read. */
export function signalPath(key: SignalKey, entityId: string): string {
  const card = (tab: string) => `/entities/${entityId}?tab=${tab}`
  switch (key) {
    case 'overdue_open':
    case 'overdue_repeat':
      return '/overdues'
    case 'claim_open':
      return card('claims')
    case 'overdue_declared':
    case 'debt_over_limit':
      return '/limits?view=debt'
    case 'rated_d':
    case 'downgraded':
      return card('rating')
    case 'sanctions_match':
      return card('sanctions')
    case 'group_trouble':
      return card('group')
    case 'sector_down':
    case 'country_worse':
      return '/sectors'
    case 'demand':
      return card('limits')
    default:
      return card('financials')
  }
}

/** The day proposed for the next look, in days from today. */
export const NEXT_LOOK_DAYS = 30

export function answerReady(outcome: Outcome | null, note: string, nextOn: string, today: string): boolean {
  if (!outcome || note.trim() === '') return false
  if (outcome === 'watch') return nextOn > today
  return true
}
