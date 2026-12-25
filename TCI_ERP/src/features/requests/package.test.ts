import { describe, expect, it } from 'vitest'
import MIGRATION from '../../../supabase/migrations/0107_identify_buyers.sql?raw'
import { matchCompany } from '../entities/matchCompany'
import { emptyRow, hasChanges, packageChanges, packageTotal, pastedBuyers, rowProblem } from './packageRows'
import { board, inTab, isOurTurn, pipelineRow } from './pipeline'
import type { InsuranceRequestWithRefs } from './types'

describe('a pasted buyer list', () => {
  it('is read by its titles, in any order', () => {
    expect(pastedBuyers('№\tНаименование\tИНН\tОтсрочка, дней\tСумма лимита\n1\tООО «Альфа»\t301234567\t60\t150 000,00\n2\tBeta LLC\t\t90\t80 000\nИтого\t\t\t\t230 000')).toEqual([
      { name: 'ООО «Альфа»', registrationNumber: '301234567', amount: 150000, days: 60 },
      { name: 'Beta LLC', registrationNumber: null, amount: 80000, days: 90 },
    ])
  })
  it('is read without titles', () => {
    expect(pastedBuyers('1\tAlpha\t301234567\t150000\t60\n2\tBeta\t305555555\t80000\t90')).toEqual([
      { name: 'Alpha', registrationNumber: '301234567', amount: 150000, days: 60 },
      { name: 'Beta', registrationNumber: '305555555', amount: 80000, days: 90 },
    ])
    expect(pastedBuyers('Alpha\t250000000\nBeta\t300000000')).toEqual([
      { name: 'Alpha', registrationNumber: null, amount: 250000000, days: null },
      { name: 'Beta', registrationNumber: null, amount: 300000000, days: null },
    ])
    expect(pastedBuyers('Alpha\nBeta').map((b) => [b.name, b.amount])).toEqual([['Alpha', null], ['Beta', null]])
  })
  it('reads the only figure as the amount, not the days', () => {
    expect(pastedBuyers('Alpha\t200\nBeta\t300').map((b) => [b.amount, b.days])).toEqual([[200, null], [300, null]])
  })
})

const REGISTRY = [
  { id: 'a', name: 'DEMO Almaty Stroy Invest LLP', country_code: 'KZ', registration_number: '1205-33' },
  { id: 'b', name: 'Beta Trade', country_code: 'UZ', registration_number: '301234567' },
  { id: 'c', name: 'Beta Trade OOO', country_code: 'RU', registration_number: null },
]
describe('finding the company', () => {
  it('by name without its legal form, or by number', () => {
    expect(matchCompany('TOO «Almaty Stroy Invest»', null, REGISTRY).exact?.id).toBe('a')
    expect(matchCompany('anything', '301 234 567', REGISTRY).exact?.id).toBe('b')
  })
  it('two of one name are offered, not chosen', () => {
    const m = matchCompany('Beta Trade', null, REGISTRY)
    expect(m.exact).toBeNull()
    expect(m.near.map((c) => c.id)).toEqual(['b', 'c'])
  })
  it('a shared common word is not a match', () => expect(matchCompany('Gamma Industrial Trade', null, REGISTRY).near).toEqual([]))
})

describe('changing a package', () => {
  const saved = [emptyRow({ id: '1', proposed_name: 'A', amount: '100', days: '60' }), emptyRow({ id: '2', entity_id: 'b', identified: true, amount: '200' })]
  it('writes only what changed', () => {
    expect(hasChanges(packageChanges(saved, saved))).toBe(false)
    const after = [{ ...saved[0]!, amount: '150', entity_id: 'a' }, emptyRow({ proposed_name: 'C', amount: '5' }), emptyRow()]
    expect(packageChanges(saved, after)).toEqual({
      added: [{ entity_id: null, proposed_name: 'C', requested_amount: 5, requested_payment_terms_days: null }],
      changed: [{ id: '1', fields: { requested_amount: 150 } }],
      identified: [{ id: '1', entityId: 'a' }],
      removed: ['2'],
    })
    expect(packageTotal(after)).toBe(155)
  })
  it('names what is wrong with a row, as the database does', () => {
    const rows = [emptyRow({ entity_id: 'b', amount: '1' }), emptyRow({ entity_id: 'b', amount: '1' }), emptyRow({ proposed_name: 'x' }), emptyRow({ amount: '1' })]
    expect(rows.map((r) => rowProblem(r, rows))).toEqual(['twice', 'twice', 'amount', 'name'])
    expect(MIGRATION).toContain('submission_buyer_twice')
  })
})

describe('whose turn', () => {
  it('follows the owner of the stage, and the policy is commercial underwriting’s', () => {
    expect(['draft', 'entity_resolution', 'sales_confirmation'].every((s) => isOurTurn(s as never, ['sales']))).toBe(true)
    expect(isOurTurn('underwriting', ['sales'])).toBe(false)
    expect(isOurTurn('accepted', ['sales'])).toBe(false)
    expect(isOurTurn('accepted', ['commercial_underwriter'])).toBe(true)
    expect(inTab('accepted', 'open', ['sales'])).toBe(true)
  })
  it('puts every live submission on one stage, the oldest first', () => {
    const row = (id: string, status: string, at: string) =>
      pipelineRow({ id, status, submitted_at: at, created_at: at, insurance_request_buyers: [{ id: 'x', requested_amount: 5, resolution_status: 'pending_entity' }] } as unknown as InsuranceRequestWithRefs)
    const columns = board([row('1', 'draft', '2026-02'), row('2', 'submitted', '2026-01'), row('3', 'bound', '2026-01'), row('4', 'accepted', '2026-01')])
    expect(columns.map((c) => c.rows.map((r) => r.id))).toEqual([['2', '1'], [], [], [], ['4']])
    expect(columns[0]!.rows[0]).toMatchObject({ requested: 5, unidentified: 1 })
  })
})
