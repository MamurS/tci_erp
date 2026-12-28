/** Letters to clients (migration 0130), pure. */

import type { ClientNotice, NoticeSeverity } from '../notices/model'

export const EMAIL_LEVELS = ['all', 'important', 'critical'] as const
export type EmailLevel = (typeof EMAIL_LEVELS)[number]
export const EMAIL_LANGUAGES = ['ru', 'uz', 'en'] as const
export type EmailLanguage = (typeof EMAIL_LANGUAGES)[number]
export type EmailStatus = 'queued' | 'sending' | 'sent' | 'failed' | 'cancelled'

export const STATUS_TONE = { queued: 'accent', sending: 'accent', sent: 'pos', failed: 'neg', cancelled: 'neutral' } as const

export interface ClientEmailState {
  enabled: boolean
  since: string | null
  recipients: number
  sent: number
  waiting: number
  waiting_since: string | null
  failed: number
}

export interface ClientEmailRow {
  id: string
  created_at: string
  sent_at: string | null
  address: string | null
  person: string | null
  company: string | null
  language: EmailLanguage
  severity: NoticeSeverity
  status: EmailStatus
  attempts: number
  last_error: string | null
  notices: ClientNotice[]
}

export interface ClientEmailSettings {
  enabled: boolean
  level: EmailLevel
  language: EmailLanguage
}

/** The mailbox as the service sees it. */
export interface MailboxStatus {
  configured: boolean
  missing: string[]
  sender: string
}

/** The schedule runs every five minutes: half an hour of waiting means that
 * the mailbox does not work. */
const STUCK_AFTER_MS = 30 * 60_000

export function isStuck(state: ClientEmailState, now: number): boolean {
  return state.enabled && state.waiting_since !== null && now - Date.parse(state.waiting_since) > STUCK_AFTER_MS
}

/** Why a letter was not delivered, as a key of `clientEmails.reasons`. */
export function failureReason(error: string | null): 'recipient_refused' | 'no_recipient' | 'other' | null {
  if (!error) return null
  if (error.startsWith('recipient_refused')) return 'recipient_refused'
  return error === 'no_recipient' ? 'no_recipient' : 'other'
}

