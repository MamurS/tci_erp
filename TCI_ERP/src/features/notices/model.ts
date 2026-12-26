/**
 * The portal's notices (migration 0100), pure: which kinds there are, where
 * each one leads and what makes it need a person's explicit answer. The
 * database derives the notices and says how serious each is; the words are
 * here (i18n `portal.notices.kinds.<kind>`), over the parameters it sends.
 */

import { formatAmount, formatDate } from '../../lib/format'

export const NOTICE_KINDS = [
  'limit_granted',
  'limit_increased',
  'limit_reduced',
  'limit_changed',
  'limit_renewed',
  'limit_declined',
  'limit_revoked',
  'limit_expiring',
  'policy_expiring',
  'policy_renewed',
  'endorsement_proposed',
  'endorsement_agreed',
  'declaration_accepted',
  'declaration_disputed',
  'claim_info_requested',
  'claim_approved',
  'claim_partially_approved',
  'claim_declined',
  'claim_paid',
  'premium_invoiced',
  'premium_overdue',
  'premium_statement',
  'offer_published',
  'contract_shared',
] as const
export type NoticeKind = (typeof NOTICE_KINDS)[number]
export type NoticeSeverity = 'critical' | 'important' | 'info'

export interface NoticeParams {
  buyer?: string | null
  amount?: number | string | null
  currency?: string | null
  previous?: number | string | null
  previous_currency?: string | null
  until?: string | null
  from?: string | null
  to?: string | null
  due?: string | null
  claim?: string | null
  statement?: string | null
  invoice?: string | null
  offer?: string | null
  contract?: string | null
  number?: number | null
}

export interface ClientNotice {
  notice_key: string
  kind: NoticeKind
  severity: NoticeSeverity
  at: string
  policy_id: string | null
  policy_number: string | null
  object_id: string
  params: NoticeParams
  seen_at: string | null
  unread: boolean
}

/** The page where the matter is dealt with. */
export function noticeHref(notice: Pick<ClientNotice, 'kind' | 'object_id'>): string {
  if (notice.kind.startsWith('limit_')) return '/portal/limits'
  if (notice.kind.startsWith('declaration_')) return '/portal/declarations'
  if (notice.kind.startsWith('claim_')) return '/portal/claims'
  if (notice.kind === 'premium_statement') return `/portal/premium/statements/${notice.object_id}`
  if (notice.kind.startsWith('premium_')) return '/portal/premium'
  if (notice.kind === 'offer_published') return `/portal/offers/${notice.object_id}`
  if (notice.kind === 'contract_shared') return '/portal/contracts'
  return '/portal/policies'
}

/** A critical notice is acknowledged by a click, one by one: the receipt is
 * the insurer's evidence. The rest are read by opening the list. */
export function needsAnswer(notice: Pick<ClientNotice, 'severity' | 'unread'>): boolean {
  return notice.severity === 'critical' && notice.unread
}

export function readOnOpen(notices: readonly ClientNotice[]): string[] {
  return notices.filter((n) => n.unread && !needsAnswer(n)).map((n) => n.notice_key)
}

/** The printable parameters; a missing one is an empty string, and the text
 * that needs it is chosen by `hasDetail`. */
export function noticeText(notice: ClientNotice, locale: string): Record<string, string> {
  const p = notice.params
  const money = (value: unknown, currency: unknown) =>
    value === null || value === undefined ? '' : `${formatAmount(Number(value), locale)} ${String(currency ?? '')}`.trim()
  const day = (value: string | null | undefined) => (value ? formatDate(value, locale) : '')
  return {
    buyer: p.buyer ?? '',
    amount: money(p.amount, p.currency),
    previous: money(p.previous, p.previous_currency ?? p.currency),
    until: day(p.until),
    from: day(p.from),
    to: day(p.to),
    due: day(p.due),
    claim: p.claim ?? '',
    invoice: p.invoice ?? '',
    statement: p.statement ?? '',
    offer: p.offer ?? '',
    contract: p.contract ?? '',
    number: p.number === null || p.number === undefined ? '' : String(p.number),
    policy: notice.policy_number ?? '',
    date: formatDate(notice.at, locale),
  }
}

/** The one value a kind's detail line rests on: without it the line is left
 * out rather than printed with a hole. */
const DETAIL_NEEDS: Partial<Record<NoticeKind, string>> = {
  limit_granted: 'until',
  limit_increased: 'previous',
  limit_reduced: 'previous',
  limit_changed: 'previous',
  limit_renewed: 'until',
  claim_approved: 'amount',
  claim_partially_approved: 'amount',
  claim_paid: 'amount',
  premium_invoiced: 'due',
  premium_statement: 'amount',
  offer_published: 'until',
}

export function hasDetail(kind: NoticeKind, text: Record<string, string>): boolean {
  const needs = DETAIL_NEEDS[kind]
  return !needs || Boolean(text[needs])
}
