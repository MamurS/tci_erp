import { describe, expect, it } from 'vitest'

import MIGRATION from '../../supabase/migrations/0150_idle_logout.sql?raw'
import { IDLE_CHOICES, IDLE_DEFAULT_MAX, choicesWithin, idlePhase, parseIdleLimits } from './idle'

const MIN = 60_000

describe('the automatic sign-out', () => {
  it('offers what the database accepts, with its default', () => {
    expect(MIGRATION).toContain(`array[${IDLE_CHOICES.join(', ')}]::smallint[]`)
    expect(MIGRATION).toContain(`idle_logout_max_minutes smallint not null default ${IDLE_DEFAULT_MAX}`)
  })
  it('warns for the last minute and then ends', () => {
    expect(idlePhase(0, 13 * MIN, 15)).toEqual({ kind: 'working' })
    expect(idlePhase(0, 14 * MIN, 15)).toEqual({ kind: 'warning', seconds: 60 })
    expect(idlePhase(0, 15 * MIN - 1, 15)).toEqual({ kind: 'warning', seconds: 1 })
    expect(idlePhase(0, 15 * MIN, 15)).toEqual({ kind: 'ended' })
    // A laptop opened the next morning.
    expect(idlePhase(0, 900 * MIN, 15)).toEqual({ kind: 'ended' })
  })
  it('never lets a person pass the maximum', () => {
    expect(parseIdleLimits({ minutes: 60, own: 60, max: 30 })).toEqual({ minutes: 30, own: 60, max: 30 })
    expect(parseIdleLimits({ own: 10, max: 30 }).minutes).toBe(10)
    expect(choicesWithin(30)).toEqual([5, 10, 15, 20, 30])
  })
  it('keeps to the default when the answer cannot be read', () => {
    expect(parseIdleLimits(null)).toEqual({ minutes: 30, own: null, max: 30 })
    expect(parseIdleLimits([]).minutes).toBe(30)
  })
})
