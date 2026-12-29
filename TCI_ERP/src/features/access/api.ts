/** Admin's reading of the log (0145). */

import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query'

import { tci } from '../../lib/supabase'
import type { AccessAction } from '../../lib/access'

export interface UnusualDay {
  day: string
  opened: number
  files: number
  usual: number
}
export interface AccessPerson {
  user_id: string
  person: string | null
  email: string | null
  role: string | null
  opened: number
  companies: number
  files: number
  last_at: string
  unusual: UnusualDay[] | null
}
export interface AccessRow {
  id: number
  at: string
  user_id: string
  person: string | null
  email: string | null
  role: string | null
  action: AccessAction
  object_type: string
  object_id: string | null
  label: string | null
  company: string | null
  file_name: string | null
  ip_masked: string | null
}
export interface AccessFilter {
  days: number
  person: string | null
  company: string | null
  filesOnly: boolean
}
/** One page of the database's answer. */
export const PAGE_SIZE = 200

export function useAccessPeople(days: number) {
  return useQuery({
    queryKey: ['access', 'people', days],
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<AccessPerson[]> => {
      const { data, error } = await tci().rpc('access_log_people', { p_days: days })
      if (error) throw error
      return (data ?? []) as AccessPerson[]
    },
  })
}

export function useAccessRows(filter: AccessFilter) {
  return useInfiniteQuery({
    queryKey: ['access', 'rows', filter],
    placeholderData: keepPreviousData,
    initialPageParam: null as number | null,
    queryFn: async ({ pageParam }): Promise<AccessRow[]> => {
      const { data, error } = await tci().rpc('access_log_page', {
        p_days: filter.days,
        p_user_id: filter.person,
        p_entity_id: filter.company,
        p_files_only: filter.filesOnly,
        p_before: pageParam,
      })
      if (error) throw error
      return (data ?? []) as AccessRow[]
    },
    getNextPageParam: (last) => (last.length < PAGE_SIZE ? null : (last.at(-1)?.id ?? null)),
  })
}
