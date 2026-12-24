import { describe, expect, it } from 'vitest'

import { stepperState } from './workStepper'

const q = ['a', 'b', 'c'].map((id) => ({ id }))

describe('the work stepper', () => {
  it('names the neighbours of the open item', () => {
    expect(stepperState(q, 'b', null)).toEqual({ index: 1, prev: q[0], next: q[2] })
  })

  it('offers what moved into the place of an item that was just decided', () => {
    expect(stepperState([q[0], q[2]], 'b', 1).next).toBe(q[2])
  })

  it('starts over after the last one, and offers nothing for an empty queue', () => {
    expect(stepperState([q[0], q[1]], 'c', 2).next).toBe(q[0])
    expect(stepperState([], 'c', 0).next).toBeNull()
  })

  it('says nothing about an item that never was in the queue', () => {
    expect(stepperState(q, 'x', null)).toEqual({ index: null, prev: null, next: null })
  })
})
