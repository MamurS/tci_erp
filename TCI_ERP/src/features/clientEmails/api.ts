/** Letters to clients: the queue lives in tci, the mailbox in the service. */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { analyticsCall } from '../../lib/provisioning'
import { tci } from '../../lib/supabase'
import type { ClientEmailRow, ClientEmailSettings, ClientEmailState, EmailLanguage, EmailLevel, EmailStatus, MailboxStatus } from './model'

const ALL = ['client-emails'] as const
const MINE = ['portal', 'client-email-settings'] as const

async function call<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await tci().rpc(fn, args)
  if (error) throw error
  return data as T
}

export function useClientEmailState() {
  return useQuery({ queryKey: [...ALL, 'state'], queryFn: () => call<ClientEmailState>('client_email_state') })
}

export function useClientEmailLog() {
  return useQuery({
    queryKey: [...ALL, 'log'],
    queryFn: async () => (await call<ClientEmailRow[] | null>('client_email_log')) ?? [],
  })
}

export function useMailbox() {
  return useQuery({
    queryKey: [...ALL, 'mailbox'],
    retry: false,
    queryFn: () => analyticsCall<MailboxStatus>('/mail/status', { method: 'GET' }),
  })
}

export function useSendTestLetter() {
  return useMutation({
    mutationFn: (language: EmailLanguage) => analyticsCall<{ address: string }>(`/mail/test?language=${language}`, { method: 'POST' }),
  })
}

export function useSetClientEmails() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (on: boolean) => call<boolean>('set_client_emails', { p_on: on }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ALL }),
  })
}

export function useRetryClientEmail() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => call<null>('retry_client_email', { p_id: id }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ALL }),
  })
}

/** The portal user's own choice. Null before 0130: the panel is not shown. */
export function useMyEmailSettings() {
  return useQuery({ queryKey: MINE, retry: false, queryFn: () => call<ClientEmailSettings | null>('client_email_settings') })
}

export function useSaveMyEmailSettings(userId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: { level: EmailLevel; language: EmailLanguage }) => {
      const { error } = await tci()
        .from('user_profiles')
        .update({ notice_email_level: input.level, notice_email_language: input.language })
        .eq('user_id', userId)
      if (error) throw error
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: MINE }),
  })
}

export interface LimitNoticeEmail {
  decision_id: string
  person: string | null
  status: EmailStatus
  sent_at: string | null
}

/** Staff, on the limit request: which of its decisions went out by letter. */
export function useLimitNoticeEmails(requestId: string) {
  return useQuery({
    queryKey: ['limits', 'notice-emails', requestId],
    queryFn: async () => (await call<LimitNoticeEmail[] | null>('limit_notice_emails', { p_request_id: requestId })) ?? [],
  })
}
