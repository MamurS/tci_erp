/**
 * The log of openings and files (0145): what a page is about, and telling the
 * database it was shown, printed, exported or downloaded. The database decides
 * what a row says; the browser sends only which object and which file.
 */

export type AccessAction = 'open' | 'print' | 'export' | 'download'

export const ACCESS_TYPES = [
  'legal_entity', 'policy', 'credit_limit_request', 'claim', 'collection_case', 'overdue_notification', 'declaration',
  'insurance_request', 'commercial_offer', 'contract_draft', 'premium_statement', 'entity_request',
  'reinsurance_treaty', 'reinsurance_account', 'reserve_valuation',
] as const
export type AccessType = (typeof ACCESS_TYPES)[number]
export interface AccessTarget {
  type: AccessType
  id: string
}

/** Longer paths first: /policies/contracts/:id is a contract, not a policy. */
const PATHS: readonly (readonly [prefix: string, type: AccessType])[] = [
  ['/portal/premium/statements/', 'premium_statement'],
  ['/portal/offers/', 'commercial_offer'],
  ['/policies/contracts/', 'contract_draft'],
  ['/policies/', 'policy'],
  ['/requests/offers/', 'commercial_offer'],
  ['/requests/', 'insurance_request'],
  ['/reinsurance/accounts/', 'reinsurance_account'],
  ['/reinsurance/', 'reinsurance_treaty'],
  ['/premium/statements/', 'premium_statement'],
  ['/claims/collection/', 'collection_case'],
  ['/claims/', 'claim'],
  ['/data/requests/', 'entity_request'],
  ['/entities/', 'legal_entity'],
  ['/limits/', 'credit_limit_request'],
  ['/declarations/', 'declaration'],
  ['/overdues/', 'overdue_notification'],
  ['/reserves/', 'reserve_valuation'],
]
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The object a page is about; null for lists, forms of new things and the rest. */
export function accessTarget(pathname: string): AccessTarget | null {
  for (const [prefix, type] of PATHS) {
    if (!pathname.startsWith(prefix)) continue
    const id = pathname.slice(prefix.length).split('/')[0] ?? ''
    return ID.test(id) ? { type, id } : null
  }
  return null
}

/** Where the log's row leads. */
export function accessPath(type: string, id: string): string | null {
  const found = PATHS.find(([prefix, t]) => t === type && !prefix.startsWith('/portal/'))
  if (!found) return null
  return type === 'commercial_offer' ? `${found[0]}${id}/edit` : `${found[0]}${id}`
}

/** Pages with nothing of a client's on them: printing them is not recorded. */
const PLAIN = ['/help', '/portal/help', '/account', '/portal/account', '/admin']

/** What is sent, or null when there is nothing to record. */
export function accessCall(action: AccessAction, pathname: string, file?: string, target = accessTarget(pathname)) {
  if (target) return { p_action: action, p_object_type: target.type, p_object_id: target.id, p_file_name: file ?? null }
  if (action === 'open' || (action === 'print' && PLAIN.some((p) => pathname.startsWith(p)))) return null
  return { p_action: action, p_object_type: 'list', p_object_id: null, p_file_name: file ?? pathname }
}

/** Never in the way of the work: a log that cannot be reached stops nobody. */
export function reportAccess(action: AccessAction, file?: string, target?: AccessTarget): void {
  if (typeof window === 'undefined') return
  const call = accessCall(action, window.location.pathname, file, target)
  if (!call) return
  void import('./supabase')
    .then(({ tci }) => tci().rpc('record_access', call))
    .then(undefined, () => undefined)
}
