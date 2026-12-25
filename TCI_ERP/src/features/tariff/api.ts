/** Data access for the tariff (0120): the database calculates, this asks. */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import { useAuth } from '../../auth/AuthContext'
import { actsAs } from '../../lib/roleGrouping'
import { tci } from '../../lib/supabase'
import { termsColumns } from '../policies/terms/model'
import type { TermsDraft } from '../policies/terms/model'
import { TARIFF_READERS, quoteTerms } from './model'
import type { KeptTariff, Tariff, TariffAssumptions, TariffScope } from './model'

const ALL = ['tariff'] as const
const PAUSE_MS = 300

function useReader(): boolean {
  const { roles } = useAuth()
  return actsAs(roles, ...TARIFF_READERS)
}

/** The value once typing pauses. */
function useSettled(value: string): string {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), PAUSE_MS)
    return () => clearTimeout(timer)
  }, [value])
  return settled
}

const scopeArgs = (scope: TariffScope, id: string) => ({
  p_submission: scope === 'submission' ? id : null,
  p_policy: scope === 'policy' ? id : null,
})

/** The rate for these terms; while they change, the last answer stays. */
export function useTariff(scope: TariffScope, id: string | undefined, draft: TermsDraft) {
  const reader = useReader()
  const terms = useSettled(JSON.stringify(quoteTerms(draft, termsColumns(draft))))
  return useQuery({
    queryKey: [...ALL, 'quote', scope, id ?? '', terms],
    enabled: reader && Boolean(id),
    staleTime: 0,
    retry: false,
    placeholderData: (previous) => previous,
    queryFn: async (): Promise<Tariff | null> => {
      const { data, error } = await tci().rpc('tariff_quote', {
        ...scopeArgs(scope, id!),
        p_terms: JSON.parse(terms) as Record<string, unknown>,
      })
      if (error) throw error
      const answer = data as unknown as Tariff | null
      return answer && typeof answer === 'object' && 'technical_rate' in answer ? answer : null
    },
  })
}

export function useKeptTariffs(scope: TariffScope, id: string, version: string) {
  const reader = useReader()
  return useQuery({
    queryKey: [...ALL, 'kept', scope, id, version],
    enabled: reader && id !== '',
    placeholderData: (previous) => previous,
    queryFn: async (): Promise<KeptTariff[]> => {
      const { data, error } = await tci()
        .from('tariff_calculations')
        .select('id, occasion, note, offered_rate, technical_rate, verdict, created_at')
        .eq(scope === 'submission' ? 'insurance_request_id' : 'policy_id', id)
        .order('created_at', { ascending: false })
      if (error) throw error
      return (data ?? []) as unknown as KeptTariff[]
    },
  })
}

export function useKeepTariff(scope: TariffScope, id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (note: string) => {
      const { error } = await tci().rpc('keep_tariff', { ...scopeArgs(scope, id), p_note: note.trim() || null })
      if (error) throw error
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: [...ALL, 'kept'] }),
  })
}

export function useTariffAssumptions() {
  const reader = useReader()
  return useQuery({
    queryKey: [...ALL, 'assumptions'],
    enabled: reader,
    queryFn: async (): Promise<TariffAssumptions> => {
      const { data, error } = await tci().from('workflow_settings').select('tariff_assumptions').single()
      if (error) throw error
      return (data as unknown as { tariff_assumptions: TariffAssumptions }).tariff_assumptions
    },
  })
}

export function useSetTariffAssumptions() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (assumptions: TariffAssumptions) => {
      const { error } = await tci().rpc('set_tariff_assumptions', { p_assumptions: assumptions })
      if (error) throw error
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ALL }),
  })
}
