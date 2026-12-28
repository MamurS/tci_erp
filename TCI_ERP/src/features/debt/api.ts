import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { tci } from '../../lib/supabase'
import type { BuyerDebt, StaffDebt } from './model'

const KEY = ['debt'] as const
const FIGURES = ['limit_amount', 'cover', 'outstanding', 'overdue', 'before_amount', 'over_limit', 'rate_uzs'] as const

function readRow<T extends BuyerDebt>(raw: unknown): T {
  const row = { ...(raw as Record<string, unknown>) }
  for (const k of FIGURES) if (row[k] != null) row[k] = Number(row[k])
  return row as unknown as T
}

/** Staff: of one buyer, or of the whole book. */
export function useBuyerDebts(entityId?: string, enabled = true) {
  return useQuery({
    queryKey: [...KEY, 'staff', entityId ?? 'all'],
    enabled,
    queryFn: async (): Promise<StaffDebt[]> => {
      const { data, error } = await tci().rpc('buyer_debts', { p_entity: entityId ?? null })
      if (error) throw error
      return ((data ?? []) as unknown[]).map((r) => readRow<StaffDebt>(r))
    },
  })
}

/** Portal: the policyholder's own buyers. */
export function useMyBuyerDebts() {
  return useQuery({
    queryKey: [...KEY, 'mine'],
    queryFn: async (): Promise<BuyerDebt[]> => {
      const { data, error } = await tci().rpc('client_buyer_debts')
      if (error) throw error
      return ((data ?? []) as unknown[]).map((r) => readRow<BuyerDebt>(r))
    },
  })
}

export function useSendDebtReport(by: 'portal' | 'staff') {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (i: { policyId: string; asOf: string; rows: { entity_id: string; outstanding: number; overdue: number }[] }) => {
      const { error } = await tci().rpc(by === 'portal' ? 'client_report_debt' : 'record_debt_report', {
        p_policy_id: i.policyId,
        p_as_of: i.asOf,
        p_rows: i.rows,
        p_note: null,
      })
      if (error) throw error
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: KEY })
      void qc.invalidateQueries({ queryKey: ['limits', 'signals'] })
    },
  })
}
