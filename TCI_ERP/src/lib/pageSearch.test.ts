import { describe, expect, it } from 'vitest'

import {
  commitRest,
  emptyingTerm,
  filterByTerms,
  joinQuery,
  lastTerm,
  normalizeSearch,
  parseTerms,
  searchRows,
  splitQuery,
  withoutChip,
} from './pageSearch'

interface Row {
  name: string
  policy: string
  country: string
}

const ROWS: Row[] = [
  { name: 'Delcreda MChJ', policy: 'TCI-10000', country: 'UZ' },
  { name: 'Delcreda MChJ', policy: 'TCI-100001', country: 'UZ' },
  { name: 'Delcreda GmbH', policy: 'TCI-10002', country: 'DE' },
  { name: 'Samarkand Textile MChJ', policy: 'TCI-2026-0001', country: 'UZ' },
  { name: 'Navoiy Oʻgʻit', policy: 'TCI-2026-0002', country: 'UZ' },
]
const fields = (r: Row) => [r.name, r.policy, r.country]

describe('parseTerms', () => {
  it('splits on commas, trims and drops empties', () => {
    expect(parseTerms(' Delcreda ,, TCI-10000 , ')).toEqual(['delcreda', 'tci-10000'])
    expect(parseTerms('')).toEqual([])
    expect(parseTerms(null)).toEqual([])
  })
})

describe('normalizeSearch', () => {
  it('ignores case, accents, spaces and Uzbek apostrophe variants', () => {
    expect(normalizeSearch('  Navoiy  Oʻgʻit ')).toBe("navoiy o'g'it")
    expect(normalizeSearch("Navoiy O‘g‘it")).toBe("navoiy o'g'it")
    expect(normalizeSearch('Société')).toBe('societe')
  })
})

describe('filterByTerms', () => {
  it('an exact number finds exactly that subject', () => {
    expect(searchRows(ROWS, 'TCI-10000', fields).map((r) => r.policy)).toEqual(['TCI-10000'])
  })

  it('a part of a value matches as contains', () => {
    expect(searchRows(ROWS, 'tci-1000', fields).map((r) => r.policy)).toEqual(['TCI-10000', 'TCI-100001', 'TCI-10002'])
  })

  it('an exact name selects that company, in every country it is in', () => {
    expect(searchRows(ROWS, 'delcreda mchj', fields)).toHaveLength(2)
    expect(searchRows(ROWS, 'delcreda', fields)).toHaveLength(3)
  })

  it('applies the terms in order, each narrowing the previous', () => {
    expect(searchRows(ROWS, 'Delcreda, DE', fields).map((r) => r.name)).toEqual(['Delcreda GmbH'])
    expect(searchRows(ROWS, 'MChJ, UZ, 2026', fields).map((r) => r.policy)).toEqual(['TCI-2026-0001'])
  })

  it('no country is needed; a country is one more term', () => {
    expect(searchRows(ROWS, 'Samarkand', fields)).toHaveLength(1)
    expect(searchRows(ROWS, 'Delcreda, UZ', fields)).toHaveLength(2)
  })

  it('finds Uzbek names whichever apostrophe is typed', () => {
    expect(searchRows(ROWS, "o'g'it", fields)).toHaveLength(1)
  })

  it('names the term that left nothing', () => {
    const query = 'Delcreda, FR'
    const { rows, matches } = filterByTerms(ROWS, parseTerms(query), fields)
    expect(rows).toHaveLength(0)
    expect(matches).toEqual(['contains', 'none'])
    expect(emptyingTerm(query, matches)).toBe('FR')
  })

  it('an empty query leaves every row', () => {
    expect(searchRows(ROWS, '  ', fields)).toHaveLength(ROWS.length)
  })
})

describe('the conditions as chips', () => {
  it('what is before the last comma is a condition, the rest is being typed', () => {
    expect(splitQuery('Samarkand, TCI-2026, U')).toEqual({ chips: ['Samarkand', 'TCI-2026'], rest: 'U' })
    expect(splitQuery('Samarkand,')).toEqual({ chips: ['Samarkand'], rest: '' })
    expect(splitQuery('Samarkand')).toEqual({ chips: [], rest: 'Samarkand' })
  })

  it('typing goes through unchanged, a space inside a term included', () => {
    for (const typed of ['S', 'New Y', 'New ', 'A, B', 'A, New '])
      expect(joinQuery(splitQuery(typed))).toBe(typed)
  })

  it('Enter makes a condition of what is typed, once', () => {
    expect(commitRest('A, b')).toBe('A, b,')
    expect(splitQuery(commitRest('A, b')).chips).toEqual(['A', 'b'])
    expect(commitRest('A, a')).toBe('A,')
    expect(commitRest('A,')).toBe('A,')
    expect(lastTerm(commitRest('A, b'))).toBe('')
  })

  it('a condition is taken out by itself; the list is filtered by the rest', () => {
    expect(withoutChip('A, B, c', 0)).toBe('B, c')
    expect(withoutChip('A,', 0)).toBe('')
    expect(searchRows(ROWS, withoutChip('Delcreda, DE, ', 1), fields)).toHaveLength(3)
  })
})
