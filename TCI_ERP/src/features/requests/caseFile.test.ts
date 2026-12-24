import { describe, expect, it } from 'vitest'

import { TRANSITIONS } from './machine'
import { REQUEST_STAGES, readiness, requestTab, stageIndex, suggestPolicyNumber } from './caseFile'
import type { InsuranceRequestStatus } from './types'

describe('the stages of a submission', () => {
  it('never go back on the way to a policy', () => {
    for (const [from, targets] of Object.entries(TRANSITIONS) as [InsuranceRequestStatus, InsuranceRequestStatus[]][])
      for (const to of targets) {
        const [a, b] = [stageIndex(from), stageIndex(to)]
        if (a !== null && b !== null) expect(b, `${from} → ${to}`).toBeGreaterThanOrEqual(a)
      }
    expect(stageIndex('bound')).toBe(REQUEST_STAGES.length)
    expect(stageIndex('withdrawn')).toBeNull()
  })
})

it('a link to the offer opens its tab; an unknown tab is the work', () => {
  expect(requestTab(null, 'offer')).toBe('offer')
  expect(requestTab(null, 'sales-window')).toBe('work')
  expect(requestTab('nonsense', null)).toBe('work')
  expect(requestTab('history', 'offer')).toBe('history')
})

it('counts what is ready', () => {
  const buyers = [
    { entity_id: 'a', resolution_status: 'limit_done' as const },
    { entity_id: 'b', resolution_status: 'ready' as const },
    { entity_id: null, resolution_status: 'pending_entity' as const },
  ]
  expect(readiness({ currency_code: 'USD' }, buyers, new Set(['a']))).toMatchObject({ buyers: 3, resolved: 2, decided: 1 })
  expect(readiness({ currency_code: 'USD' }, buyers, new Set()).missing).not.toContain('currency_code')
})

it('follows this year’s numbers and invents none', () => {
  expect(suggestPolicyNumber(['TCI-2026-0009', 'TCI-2026-0010', 'TCI-2025-0044', 'TCI-2026-0010-R1'], 2026)).toBe('TCI-2026-0011')
  expect(suggestPolicyNumber(['TCI-2025-0044'], 2026)).toBe('')
})
