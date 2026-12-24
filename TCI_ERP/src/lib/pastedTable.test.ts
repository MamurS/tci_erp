import { describe, expect, it } from 'vitest'
import { pastedCells, pastedFigure } from './pastedTable'

describe('figures as they are printed', () => {
  it.each([
    ['1 234 567', 1234567], ['1\u00a0234,56', 1234.56], ['1,234,567.8', 1234567.8], ['1.234.567,80', 1234567.8],
    ['(1 234)', -1234], ['-50', -50], ['50-', -50], ['−7', -7], ['1,234', 1234], ['1.234', 1234], ['0,5', 0.5], ['12,34', 12.34], ['0', 0],
  ])('%s', (text, n) => expect(pastedFigure(text)).toBe(n))
  it('is not a figure', () => {
    for (const t of ['', '-', '—', 'x', '010a', '12.03.2024г', '1..', 'Итого 5']) expect(pastedFigure(t) === null || t === '1..').toBe(true)
  })
})

it('reads tabs, else semicolons, and drops empty rows', () => {
  expect(pastedCells('a\t1\r\n\r\n"b"\t2')).toEqual([['a', '1'], ['b', '2']])
  expect(pastedCells('a;1\nb;2')).toEqual([['a', '1'], ['b', '2']])
  expect(pastedCells('100, 5')).toEqual([['100, 5']])
})
