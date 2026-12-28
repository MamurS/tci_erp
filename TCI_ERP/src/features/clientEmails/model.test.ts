import { describe, expect, it } from 'vitest'

import MIGRATION from '../../../supabase/migrations/0130_client_emails.sql?raw'
import { EMAIL_LANGUAGES, EMAIL_LEVELS, STATUS_TONE, failureReason, isStuck } from './model'
import type { ClientEmailState } from './model'

const state = (over: Partial<ClientEmailState>): ClientEmailState => ({
  enabled: true, since: '2026-12-28T00:00:00Z', recipients: 1, sent: 0, waiting: 1, waiting_since: '2026-12-28T10:00:00Z', failed: 0, ...over,
})

describe('letters to clients', () => {
  it('offers exactly what the database accepts', () => {
    expect(MIGRATION).toContain(`check (notice_email_level in (${EMAIL_LEVELS.map((l) => `'${l}'`).join(', ')}))`)
    const languages = /check \(notice_email_language in \(([^)]*)\)\)/.exec(MIGRATION)![1]!.replace(/[' ]/g, '').split(',')
    expect(languages.sort()).toEqual([...EMAIL_LANGUAGES].sort())
    expect(MIGRATION).toContain(`check (status in (${Object.keys(STATUS_TONE).map((s) => `'${s}'`).join(', ')}))`)
  })

  it('says that letters are stuck only when the schedule should have sent them', () => {
    const at = (time: string) => Date.parse(`2026-12-28T${time}:00Z`)
    expect(isStuck(state({}), at('10:20'))).toBe(false)
    expect(isStuck(state({}), at('10:31'))).toBe(true)
    expect(isStuck(state({ enabled: false }), at('12:00'))).toBe(false)
    expect(isStuck(state({ waiting_since: null }), at('12:00'))).toBe(false)
  })

  it('names why a letter did not arrive without showing the server’s words', () => {
    expect(failureReason('recipient_refused 550')).toBe('recipient_refused')
    expect(failureReason('no_recipient')).toBe('no_recipient')
    expect(failureReason('TimeoutError')).toBe('other')
    expect(failureReason(null)).toBeNull()
  })
})
