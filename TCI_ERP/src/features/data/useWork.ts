/** The desk's work, read from the four places it arrives through. */

import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'

import { useAuth } from '../../auth/AuthContext'
import { tci } from '../../lib/supabase'
import { useEntities } from '../entities/api'
import { useLimitQueue } from '../limits/workbench/api'
import { useBuyerProposals, useEntityRequests } from './api'
import { myWork, workItems } from './worklist'
import type { UnidentifiedBuyer } from './worklist'

function useUnidentifiedBuyers() {
  return useQuery({
    queryKey: ['data', 'unidentified-buyers'],
    queryFn: async (): Promise<UnidentifiedBuyer[]> => {
      const { data, error } = await tci()
        .from('insurance_request_buyers')
        .select(
          'id, request_id, proposed_name, requested_amount, created_at, insurance_requests(request_number, status, currency_code, legal_entities(name, country_code))',
        )
        .is('entity_id', null)
        .order('created_at')
      if (error) throw error
      return (data ?? []) as unknown as UnidentifiedBuyer[]
    },
  })
}

export function useWork() {
  const { session } = useAuth()
  const me = session?.user.id
  const requests = useEntityRequests()
  const buyers = useUnidentifiedBuyers()
  const proposals = useBuyerProposals()
  const limits = useLimitQueue()
  const entities = useEntities()

  const items = useMemo(() => {
    const names = new Map((entities.data ?? []).map((e) => [e.id, e.name]))
    return workItems({
      requests: requests.data ?? [],
      buyers: buyers.data ?? [],
      proposals: proposals.data ?? [],
      limits: limits.data ?? [],
      nameOf: (id) => names.get(id),
    })
  }, [requests.data, buyers.data, proposals.data, limits.data, entities.data])

  return {
    items,
    mine: useMemo(() => myWork(items, me), [items, me]),
    closed: useMemo(() => (requests.data ?? []).filter((r) => !['new', 'in_progress'].includes(r.status)), [requests.data]),
    buyers: buyers.data ?? [],
    proposals: proposals.data ?? [],
    limits: limits.data ?? [],
    isLoading: requests.isLoading || buyers.isLoading || proposals.isLoading || limits.isLoading,
  }
}
