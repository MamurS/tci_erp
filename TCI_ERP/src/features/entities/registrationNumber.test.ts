import { expect, it } from 'vitest'

import { registrationNumberHint } from './registrationNumber'

it('hints at a tax number of the wrong length, only where the length is known', () => {
  expect(registrationNumberHint('UZ', '301234567')).toBeNull()
  expect(registrationNumberHint('UZ', ' 30123456 ')).toBe('entities.numberHint.UZ')
  expect(registrationNumberHint('UZ', '30123456A')).toBe('entities.numberHint.UZ')
  expect(registrationNumberHint('KZ', '940140000385')).toBeNull()
  expect(registrationNumberHint('KZ', '94014')).toBe('entities.numberHint.KZ')
  expect(registrationNumberHint('UZ', '')).toBeNull()
  expect(registrationNumberHint('DE', 'HRB 1')).toBeNull()
  expect(registrationNumberHint(null, '1')).toBeNull()
})
