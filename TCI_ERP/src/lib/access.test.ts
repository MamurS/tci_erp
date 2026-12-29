import { describe, expect, it } from 'vitest'

import APP from '../App.tsx?raw'
import MIGRATION from '../../supabase/migrations/0145_access_log.sql?raw'
import { ACCESS_TYPES, accessCall, accessPath, accessTarget } from './access'

const ID = '11111111-2222-4333-8444-555555555555'

describe('what a page is about', () => {
  it('names the object of a page, its reports and its print version', () => {
    expect(accessTarget(`/entities/${ID}`)).toEqual({ type: 'legal_entity', id: ID })
    expect(accessTarget(`/entities/${ID}/report`)).toEqual({ type: 'legal_entity', id: ID })
    expect(accessTarget(`/policies/contracts/${ID}/print`)).toEqual({ type: 'contract_draft', id: ID })
    expect(accessTarget(`/policies/${ID}/endorsements/${ID}/print`)).toEqual({ type: 'policy', id: ID })
    expect(accessTarget(`/claims/collection/${ID}`)).toEqual({ type: 'collection_case', id: ID })
    expect(accessTarget(`/portal/offers/${ID}`)).toEqual({ type: 'commercial_offer', id: ID })
  })
  it('is nothing for lists and new things', () => {
    for (const path of ['/', '/entities', '/policies/new', '/claims', '/agenda']) expect(accessTarget(path)).toBeNull()
  })
  it('knows every page of one object in the application', () => {
    // Sectors are our own reference data, the guide is public to staff.
    const routes = [...APP.matchAll(/path="([^"]*:[^"]*)"/g)]
      .map((m) => m[1]!)
      .filter((p) => !/^(sectors|help|buyers|policyholders)/.test(p))
      .map((p) => (/^(offers|premium)\/.*:/.test(p) && !APP.includes(`path="${p}" element={<Premium`) && p.startsWith('offers') ? `portal/${p}` : p))
    expect(routes.length).toBeGreaterThan(15)
    for (const route of routes) expect(accessTarget(`/${route.replace(/:\w+/g, ID)}`), route).not.toBeNull()
  })
  it('the database knows every type, and every type leads back to its page', () => {
    for (const type of ACCESS_TYPES) {
      expect(MIGRATION).toContain(`p_type = '${type}'`)
      expect(accessTarget(accessPath(type, ID)!)).toEqual({ type, id: ID })
    }
  })
})

describe('what is sent', () => {
  it('an opening needs an object; a file from a list is recorded by its name', () => {
    expect(accessCall('open', '/entities')).toBeNull()
    expect(accessCall('export', '/entities', 'companies.csv')).toEqual({
      p_action: 'export', p_object_type: 'list', p_object_id: null, p_file_name: 'companies.csv',
    })
    expect(accessCall('print', '/help/x')).toBeNull()
    expect(accessCall('print', `/entities/${ID}/report`)?.p_object_id).toBe(ID)
  })
})
