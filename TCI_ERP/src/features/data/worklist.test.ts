import { expect, it } from 'vitest'
import MIGRATION from '../../../supabase/migrations/0107_identify_buyers.sql?raw'
import { myWork, parseItem, workItems } from './worklist'

it('puts who is blocked first, then the oldest; closed and other people’s work apart', () => {
  const items = workItems({
    nameOf: () => 'Held',
    requests: [
      { id: 'r1', kind: 'new_company', status: 'new', requested_name: 'N', assigned_to: 'me', requested_by: 'u', created_at: '2026-01-02' },
      { id: 'r2', kind: 'statements_update', status: 'in_progress', requested_name: null, entity_id: 'e', assigned_to: 'other', requested_by: 'u', created_at: '2026-01-01' },
      { id: 'r3', kind: 'new_company', status: 'rejected', created_at: '2026-01-01' },
    ] as never,
    buyers: [
      { id: 'b1', proposed_name: 'B', created_at: '2026-01-05', insurance_requests: { status: 'draft', request_number: 'IR-1' } },
      { id: 'b2', proposed_name: 'C', created_at: '2026-01-04', insurance_requests: { status: 'withdrawn', request_number: 'IR-2' } },
    ] as never,
    proposals: [{ id: 'p1', proposed_name: 'P', created_at: '2026-01-06', policies: null }] as never,
    limits: [
      { request_id: 'l1', status: 'information_gathering', buyer_name: 'L', requested_amount: 5, currency_code: 'USD', submitted_at: '2026-01-07', information_gaps: ['address'] },
      { request_id: 'l2', status: 'submitted', buyer_name: 'M' },
    ] as never,
  })
  expect(items.map((i) => i.key)).toEqual(['limit:l1', 'proposal:p1', 'buyer:b1', 'request:r2', 'request:r1'])
  expect(items[3]!.company).toBe('Held')
  expect(myWork(items, 'me').map((i) => i.key)).not.toContain('request:r2')
  expect(MIGRATION).toContain("v_status in ('declined', 'withdrawn', 'bound')")
})
it('opens only what the list can hold', () => {
  expect(parseItem('buyer:1')).toEqual({ kind: 'buyer', id: '1' })
  expect(parseItem('request:1')).toBeNull()
  expect(parseItem(null)).toBeNull()
})
