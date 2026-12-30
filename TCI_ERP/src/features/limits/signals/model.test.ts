import { describe, expect, it } from 'vitest'

import M132 from '../../../../supabase/migrations/0132_early_warning.sql?raw'
import M135 from '../../../../supabase/migrations/0135_buyer_debt.sql?raw'
import en from '../../../i18n/locales/en.json'
import ru from '../../../i18n/locales/ru.json'
import uz from '../../../i18n/locales/uz.json'
import { DOSSIER_RULES } from '../dossier'
import { OUTCOMES, SIGNAL_KEYS, answerReady, awaits, countByFilter, mayAnswer, seenMarks, signalPath, sortWatched } from './model'
import type { Signal, WatchedBuyer } from './model'

const signal = (over: Partial<Signal> = {}): Signal => ({
  key: 'loss', weight: 2, since: null, marks: ['loss:1'], params: { year: 2025 }, new: true, ...over,
})
const buyer = (over: Partial<WatchedBuyer> = {}): WatchedBuyer => ({
  entity_id: 'e', name: 'A', country_code: 'UZ', grade: 'B1', limits_count: 1, policyholders_count: 1, exposure_uzs: 10,
  missing_rates: 0, level: 'watch', is_new: true, since: null, signals: [signal()], last_review: null, ...over,
})

describe('early signals mirror 0132', () => {
  it('knows every signal the database raises, and no other', () => {
    const body = M132.slice(M132.indexOf('function tci.buyer_signals_of'), M132.indexOf('function tci.signal_level'))
    const raised = new Set([...body.matchAll(/select [a-z]+\.(?:entity_id|id), '([a-z_]+)'(?: as key)?, [123]/g)].map((m) => m[1]))
    // 0135 adds one to the function's text
    expect(M135).toContain("select b.buyer_id, ''debt_over_limit'', 2, min(b.reported_at)")
    raised.add('debt_over_limit')
    expect([...raised].sort()).toEqual([...SIGNAL_KEYS].sort())
  })

  it('offers the outcomes the database takes', () => {
    expect(M132).toContain(`not in (${OUTCOMES.map((o) => `'${o}'`).join(', ')})`)
    expect(M132).toContain("perform tci.require_role('credit_underwriter');")
  })

  it('uses the thresholds of the buyer dossier', () => {
    expect(M132).toContain(`interval '${DOSSIER_RULES.staleMonths} months'`)
    expect(M132).toContain(String(DOSSIER_RULES.payablesDaysRise))
  })

  it('has a name and a sentence for each signal in every language', () => {
    for (const locale of [en, ru, uz]) {
      const words = locale.limits.signals
      expect(Object.keys(words.names).sort()).toEqual([...SIGNAL_KEYS].sort())
      expect(Object.keys(words.points).sort()).toEqual([...SIGNAL_KEYS, 'statements_none'].sort())
      expect(Object.keys(words.outcomes)).toEqual([...OUTCOMES])
    }
  })
})

describe('the list', () => {
  it('puts the unanswered first, then the urgent, then the larger', () => {
    const rows = [
      buyer({ name: 'answered act', level: 'act', is_new: false }),
      buyer({ name: 'small', exposure_uzs: 1 }),
      buyer({ name: 'large', exposure_uzs: 9 }),
      buyer({ name: 'act', level: 'act', exposure_uzs: 0 }),
    ]
    expect(sortWatched(rows).map((r) => r.name)).toEqual(['act', 'large', 'small', 'answered act'])
  })

  it('never counts «for information» as waiting', () => {
    expect(awaits(buyer({ level: 'note' }))).toBe(false)
    expect(countByFilter([buyer(), buyer({ level: 'note' }), buyer({ level: 'act', is_new: false })])).toEqual({
      all: 3, new: 1, act: 1, watch: 1, note: 1,
    })
  })

  it('answers exactly the facts shown', () => {
    expect(seenMarks(buyer({ signals: [signal(), signal({ marks: ['overdue:1', 'overdue:2'] })] }))).toEqual(['loss:1', 'overdue:1', 'overdue:2'])
  })
})

describe('the answer', () => {
  it('is the credit underwriter’s', () => {
    expect(mayAnswer(['credit_underwriter'])).toBe(true)
    expect(mayAnswer(['credit_analyst'])).toBe(false)
    expect(mayAnswer(['admin'])).toBe(false)
  })

  it('needs an outcome, a reason and, to watch, a later day', () => {
    const today = '2026-12-28'
    expect(answerReady(null, 'x', '', today)).toBe(false)
    expect(answerReady('keep', ' ', '', today)).toBe(false)
    expect(answerReady('keep', 'x', '', today)).toBe(true)
    expect(answerReady('watch', 'x', '', today)).toBe(false)
    expect(answerReady('watch', 'x', today, today)).toBe(false)
    expect(answerReady('watch', 'x', '2026-12-29', today)).toBe(true)
  })

  it('leads to where each fact is read', () => {
    expect(signalPath('loss', 'e')).toBe('/entities/e?tab=financials')
    expect(signalPath('overdue_open', 'e')).toBe('/overdues')
    expect(signalPath('downgraded', 'e')).toBe('/entities/e?tab=rating')
  })
})
