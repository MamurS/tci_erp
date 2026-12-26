import { describe, expect, it } from 'vitest'

import MIGRATION from '../../../supabase/migrations/0128_lists_and_views.sql?raw'
import { pastedBuyers } from '../requests/packageRows'
import { checkRows, MAX_ROWS, willBeSent } from './buyerList'
import type { EntitySearchHit } from './types'

const hit = (id: string): EntitySearchHit => ({ id, name: id, country_code: 'UZ', registration_number: null })
const NONE = { ids: new Set<string>(), names: new Set<string>() }
const TABLE = 'Байер\tИНН\tЛимит\tОтсрочка\nАльфа\t301234567\t50 000\t60\nБета\t\t20000\t30\nАльфа\t301234567\t1\t\nГамма\t\t\t\nДельта\t\t500\t'

describe('a list of buyers from Excel', () => {
  const rows = pastedBuyers(TABLE)

  it('limits: a company we hold is ready, another one we identify; a repeat, no amount and an open request stay out', () => {
    const checked = checkRows('limits', rows, new Map([[0, hit('a')], [2, hit('a')]]), { ...NONE, names: new Set(['дельта']) })
    expect(checked.map((r) => r.state)).toEqual(['ready', 'identify', 'twice', 'amount', 'open'])
    expect(checked.filter(willBeSent)).toHaveLength(2)
    expect(checked[0]).toMatchObject({ amount: 50000, days: 60 })
  })

  it('declaration: only a company we hold can be declared, whatever is open on it', () => {
    const checked = checkRows('declaration', rows, new Map([[0, hit('a')], [4, hit('d')]]), { ...NONE, ids: new Set(['a']) })
    expect(checked.map((r) => r.state)).toEqual(['ready', 'unknown', 'unknown', 'unknown', 'ready'])
  })

  it('reads a turnover column by its heading', () => {
    expect(pastedBuyers('Buyer\tTurnover\nAlfa LLC\t1,250.50')[0]).toMatchObject({ name: 'Alfa LLC', amount: 1250.5 })
    expect(pastedBuyers('Байер\tОборот за период\nАльфа\t1 250,50')[0]).toMatchObject({ amount: 1250.5 })
  })

  it('keeps to the bounds the database checks', () => {
    const [match, limits, lines] = [...MIGRATION.matchAll(/jsonb_array_length\(p_rows\) > (\d+)/g)].map((m) => Number(m[1]))
    expect([match, limits, lines]).toEqual([MAX_ROWS.limits, MAX_ROWS.limits, MAX_ROWS.declaration])
  })
})
