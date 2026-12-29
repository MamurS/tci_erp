import { describe, expect, it, vi } from 'vitest'

import SERVICE from '../../../../../services/analytics/app/rate.py?raw'
import M152 from '../../../../supabase/migrations/0152_rating_by_the_service.sql?raw'
import en from '../../../i18n/locales/en.json'
import { ProvisioningError, ProvisioningUnavailableError } from '../../../lib/provisioning'
import { RATE_REFUSALS, rateErrorKey } from './rateErrors'

vi.mock('../../../lib/supabase', () => ({ supabase: {} }))

describe('why a rating was not calculated', () => {
  it('names every refusal the service and the database give', () => {
    const given = new Set([
      ...[...SERVICE.matchAll(/"code": "(\w+)"/g)].map((m) => m[1]),
      ...[...M152.matchAll(/raise exception '(rating_\w+):/g)].map((m) => m[1]),
    ])
    given.delete('rating_result_invalid') // our own answer refused: nothing the person can do
    expect([...given].sort()).toEqual(Object.keys(RATE_REFUSALS).sort())
  })
  it('has a sentence for each, and one for the rest', () => {
    const at = (key: string) => key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], en)
    for (const key of [...Object.values(RATE_REFUSALS), rateErrorKey(new Error('x'))]) expect(at(key), key).toBeTypeOf('string')
    expect(rateErrorKey(new ProvisioningError(409, 'rating_rate_missing', ''))).toBe('rating.errors.rateMissing')
    expect(rateErrorKey(new ProvisioningError(409, 'rating_result_invalid', ''))).toBe('rating.errors.unknown')
    expect(rateErrorKey(new ProvisioningUnavailableError())).toBe('rating.serviceUnavailable')
  })
})
