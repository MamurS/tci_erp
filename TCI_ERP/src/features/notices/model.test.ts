import { describe, expect, it } from 'vitest'

import en from '../../i18n/locales/en.json'
import ru from '../../i18n/locales/ru.json'
import uz from '../../i18n/locales/uz.json'
import MIGRATION from '../../../supabase/migrations/0100_client_notices.sql?raw'
import RENEWAL from '../../../supabase/migrations/0103_policy_renewal.sql?raw'
import RECEIVABLES from '../../../supabase/migrations/0124_receivables.sql?raw'
import { NOTICE_KINDS, hasDetail, needsAnswer, noticeHref, noticeText, readOnOpen } from './model'
import type { ClientNotice, NoticeKind } from './model'

const notice = (over: Partial<ClientNotice>): ClientNotice => ({
  notice_key: 'limit:1',
  kind: 'limit_revoked',
  severity: 'critical',
  at: '2026-12-23T08:00:00Z',
  policy_id: 'p',
  policy_number: 'TCI-1',
  object_id: 'o',
  params: { buyer: 'Acme' },
  seen_at: null,
  unread: true,
  ...over,
})

describe('client notices', () => {
  it('knows exactly the kinds the database sends', () => {
    const claims = /to_status in \('info_requested', ([^)]*)\)\n/.exec(MIGRATION)
    expect(claims).not.toBeNull()
    const sent = new Set<string>([...MIGRATION.matchAll(/then '(limit_[a-z]+)'|else '(limit_[a-z]+)'/g)].map((m) => m[1] ?? m[2]))
    for (const m of MIGRATION.matchAll(/'((?:limit|policy|declaration|premium|offer|contract)_(?:expiring|accepted|disputed|invoiced|overdue|published|shared))'/g))
      sent.add(m[1])
    for (const status of ['info_requested', ...claims![1].split(', ').map((s) => s.replace(/'/g, ''))]) sent.add(`claim_${status}`)
    // 0103 adds the endorsements and the renewal
    for (const m of RENEWAL.matchAll(/'((?:endorsement|policy)_(?:proposed|agreed|renewed))', '(?:important|info)'/g)) sent.add(m[1]!)
    // 0124 adds the reconciliation statement of premium
    expect(RECEIVABLES).toContain("'premium_statement', 'important'")
    sent.add('premium_statement')
    expect([...sent].sort()).toEqual([...NOTICE_KINDS].sort())
  })

  it('has a title and a detail for every kind in the three languages', () => {
    for (const locale of [en, ru, uz]) {
      const kinds = locale.portal.notices.kinds as Record<string, { title: string; detail: string }>
      expect(Object.keys(kinds).sort()).toEqual([...NOTICE_KINDS].sort())
      for (const kind of NOTICE_KINDS) {
        expect(kinds[kind].title, kind).toBeTruthy()
        expect(kinds[kind].detail, kind).toBeTruthy()
      }
    }
  })

  it('a critical notice waits for an answer; the others are read by opening the list', () => {
    const list = [
      notice({ notice_key: 'a' }),
      notice({ notice_key: 'b', severity: 'important', kind: 'limit_declined' }),
      notice({ notice_key: 'c', severity: 'info', kind: 'limit_granted', unread: false }),
    ]
    expect(list.filter(needsAnswer).map((n) => n.notice_key)).toEqual(['a'])
    expect(readOnOpen(list)).toEqual(['b'])
  })

  it('leads to the page where the matter is dealt with', () => {
    expect(noticeHref(notice({}))).toBe('/portal/limits')
    expect(noticeHref(notice({ kind: 'offer_published', object_id: '42' }))).toBe('/portal/offers/42')
    for (const kind of NOTICE_KINDS) expect(noticeHref({ kind, object_id: 'x' })).toMatch(/^\/portal/)
  })

  it('leaves out a detail whose value is missing instead of printing a hole', () => {
    const text = noticeText(notice({ kind: 'limit_granted', params: { buyer: 'Acme', amount: 5000, currency: 'USD', until: null } }), 'en')
    expect(text.amount).toBe('5,000 USD')
    expect(hasDetail('limit_granted', text)).toBe(false)
    expect(hasDetail('limit_revoked' as NoticeKind, text)).toBe(true)
  })
})
