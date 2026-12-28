/**
 * What a letter to a client is made of: the portal's own notice texts, the
 * letter's frame, the months as formatDate writes them, and where each kind of
 * notice leads. The analytics service writes the letters, so it carries this
 * as app/mail_texts.json; letterTexts.test.ts fails when the two differ and
 * rewrites the file when run with UPDATE_MAIL_TEXTS=1.
 */

import { formatDate } from '../../lib/format'
import { NOTICE_KINDS, noticeHref } from '../notices/model'

interface Locale {
  portal: { notices: { kinds: Record<string, { title: string; detail: string }> } }
  clientEmails: { letter: Record<string, string> }
}

const month = (n: number, language: string) =>
  formatDate(`2039-${String(n).padStart(2, '0')}-05`, language).replace('05', '{d}').replace('2039', '{y}')

export function buildLetterTexts(locales: Record<'ru' | 'en' | 'uz', Locale>) {
  const languages = Object.fromEntries(
    Object.entries(locales).map(([language, locale]) => [
      language,
      {
        months: Array.from({ length: 12 }, (_, i) => month(i + 1, language)),
        letter: locale.clientEmails.letter,
        kinds: locale.portal.notices.kinds,
      },
    ]),
  )
  return {
    ...languages,
    paths: NOTICE_KINDS.map((kind) => [kind, noticeHref({ kind, object_id: '{id}' })]),
    sample: [
      {
        kind: 'limit_revoked', severity: 'critical', at: '2026-12-28T05:00:00+00:00', policy_number: 'TCI-2026-0001', object_id: 'sample',
        params: { buyer: 'Example Trading LLC' },
      },
      {
        kind: 'premium_invoiced', severity: 'info', at: '2026-12-28T05:00:00+00:00', policy_number: 'TCI-2026-0001', object_id: 'sample',
        params: { invoice: 'INV-0001', amount: 12500, currency: 'USD', due: '2027-01-15' },
      },
    ],
  }
}
