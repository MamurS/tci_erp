import { describe, expect, it } from 'vitest'

import { neededRem, widthRem, yieldColumns } from './columnFit'

const columns = ['fill', '10rem', 'calc(3rem + 2rem)', '8rem']

describe('columns give way before a name does', () => {
  it('reads widths and their sums', () => {
    expect(widthRem('calc(3rem + 2rem)')).toBe(5)
    expect(neededRem(columns, '13rem', [])).toBe(36)
  })

  it('drops columns in the declared order, only as many as it must', () => {
    expect(yieldColumns(columns, 40, '13rem', [3, 1])).toEqual([])
    expect(yieldColumns(columns, 30, '13rem', [3, 1])).toEqual([3])
    expect(yieldColumns(columns, 20, '13rem', [3, 1])).toEqual([3, 1])
  })

  it('counts what the person hid, and waits until the box is measured', () => {
    expect(yieldColumns(columns, 30, '13rem', [3, 1], [1])).toEqual([])
    expect(yieldColumns(columns, 0, '13rem', [3, 1])).toEqual([])
  })
})
