import { describe, expect, it } from 'vitest'

import ENGINE from '../../../../../credit_engine/src/credit_engine/limits.py?raw'
import M152 from '../../../../supabase/migrations/0152_rating_by_the_service.sql?raw'
import en from '../../../i18n/locales/en.json'
import ru from '../../../i18n/locales/ru.json'
import uz from '../../../i18n/locales/uz.json'
import { isFreeZone, limitMethodOutdated, ownersKnown } from './limitFacts'

describe('limit facts', () => {
  it('sees a free zone by form, name or address', () => {
    for (const e of [
      { name: 'Gulf Commodities', legal_form: 'FZE' },
      { name: 'Trade', legal_form: 'FZ-LLC' },
      { name: 'Trade DMCC' },
      { name: 'Trade', address: 'Dubai, Jebel Ali Free Zone, LOB 15' },
      { name: 'Trade', address: 'Свободная экономическая зона «Навои»' },
      { name: 'Trade', address: 'г. Навои, СЭЗ «Навои»' },
    ]) expect(isFreeZone(e), JSON.stringify(e)).toBe(true)
    for (const e of [
      { name: 'Dubai Fresh Foods LLC', legal_form: 'LLC', address: 'Dubai, Al Aweer Central Market 7' },
      { name: 'Freezer Parts GmbH', legal_form: 'GmbH', address: null },
    ]) expect(isFreeZone(e), JSON.stringify(e)).toBe(false)
  })
  it('reads a free zone as the database does (0152)', () => {
    // The same patterns; \y is Postgres's word boundary, ours for Cyrillic is
    // spelled out because \b knows Latin letters only.
    for (const p of ['^(FZE|FZCO|FZC|FZ-?LLC|DMCC)$', '\\y(FZE|FZCO|FZC|FZ-?LLC|DMCC)\\y',
      'free\\s*(trade\\s*|economic\\s*)?zone|freezone|свободн\\S*\\s+(экономическ\\S*\\s+)?зон|\\yСЭЗ\\y|erkin\\s+iqtisodiy'])
      expect(M152).toContain(`'${p}'`)
    expect(M152).toContain("o.ended_at is null and o.role <> 'director'")
  })
  it('a director or a former owner does not make the owners known', () => {
    expect(ownersKnown([{ role: 'director', ended_at: null }, { role: 'shareholder', ended_at: '2026-01-01' }])).toBe(false)
    expect(ownersKnown([{ role: 'beneficial_owner', ended_at: null }])).toBe(true)
    expect(ownersKnown(undefined)).toBe(false)
  })
  it('knows a limit of the former method; a manual rating has none', () => {
    expect(['0.1.0', '0.4.0', '0.4.12'].every(limitMethodOutdated)).toBe(true)
    expect(['0.5.0', '0.10.0', '1.0.0', 'manual', null].some(limitMethodOutdated)).toBe(false)
  })
  it.each([['en', en], ['ru', ru], ['uz', uz]])('names every capacity and reduction of the engine in %s', (_l, c) => {
    const r = (c as unknown as { rating: Record<string, Record<string, string>> }).rating
    const models = [...ENGINE.matchAll(/model="(\w+)"/g)].map((m) => m[1])
    const reductions = [...ENGINE.matchAll(/add\("(\w+)"/g)].map((m) => m[1])
    expect(models).toHaveLength(3)
    expect(reductions).toHaveLength(6)
    for (const k of models) expect(r.models[k], k).toBeTruthy()
    for (const k of reductions) expect(r.reductions[k], k).toBeTruthy()
  })
})
