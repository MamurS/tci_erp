import { describe, expect, it } from 'vitest'

import MIGRATION from '../../../../supabase/migrations/0103_policy_renewal.sql?raw'
import { RENEWAL_NOTICE_DAYS, daysToExpiry, mayRenew, renewalDates, renewalNumber, yearOfCover } from './model'

describe('contract with migration 0103', () => {
  it('asks as early as the Agenda and renews the same statuses', () => {
    expect(MIGRATION).toContain(`renewal_notice_days integer not null default ${RENEWAL_NOTICE_DAYS}`)
    expect(MIGRATION).toContain("if v_old.status not in ('active', 'suspended', 'expired') then")
    expect((['draft', 'active', 'suspended', 'expired', 'cancelled', 'annulled'] as const).filter(mayRenew)).toEqual([
      'active',
      'suspended',
      'expired',
    ])
  })
})

describe('the dates of a renewal', () => {
  it('follow without a gap and keep the length', () => {
    expect(renewalDates({ inception_date: '2026-01-01', expiry_date: '2026-12-31' })).toEqual({
      inception: '2027-01-01',
      expiry: '2027-12-31',
    })
    // across a leap day a year stays a year
    expect(renewalDates({ inception_date: '2026-07-01', expiry_date: '2027-06-30' })).toEqual({
      inception: '2027-07-01',
      expiry: '2028-06-30',
    })
    // «anniversary to anniversary»: not whole months, so the same days
    expect(renewalDates({ inception_date: '2026-01-01', expiry_date: '2027-01-01' })).toEqual({
      inception: '2027-01-02',
      expiry: '2028-01-02',
    })
  })

  it('counts the days left', () => {
    expect(daysToExpiry('2026-12-31', '2026-12-23')).toBe(8)
    expect(daysToExpiry('2026-12-20', '2026-12-23')).toBe(-3)
  })
})

describe('the suggested number', () => {
  it('is the first free one of the series', () => {
    expect(renewalNumber('TCI-2026-0001', [])).toBe('TCI-2026-0001-R1')
    expect(renewalNumber('TCI-2026-0001', ['TCI-2026-0001-R1'])).toBe('TCI-2026-0001-R2')
    expect(renewalNumber('TCI-2026-0001-R2', [])).toBe('TCI-2026-0001-R3')
  })
})

describe('a year of cover', () => {
  it('ends the day before its anniversary', () => {
    expect(yearOfCover('2027-01-01')).toBe('2027-12-31')
    expect(yearOfCover('2027-03-01')).toBe('2028-02-29')
  })
})
