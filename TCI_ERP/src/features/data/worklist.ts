/**
 * One list of the information desk's work, whichever door it came through: a
 * data request, a buyer of a submission or of a policyholder's limit request
 * that is not yet a company, a limit request waiting for a buyer's data. Pure.
 */

import type { InformationGap } from '../limits/information'
import type { QueueRow } from '../limits/workbench/types'
import { isOpen } from './requests'
import type { EntityRequest, RequestKind } from './types'

export interface UnidentifiedBuyer {
  id: string
  request_id: string
  proposed_name: string | null
  requested_amount: number
  created_at: string
  insurance_requests: {
    request_number: string
    status: string
    currency_code: string | null
    legal_entities: { name: string; country_code: string } | null
  } | null
}

export interface BuyerProposal {
  id: string
  policy_id: string
  proposed_name: string
  proposed_registration_number: string | null
  proposed_country_code: string | null
  requested_amount: number
  currency_code: string
  requested_payment_terms_days: number | null
  justification: string | null
  status: string
  created_at: string
  policies: { policy_number: string; legal_entities: { name: string } | null } | null
}

export type WorkKind = 'limit' | 'proposal' | 'buyer' | RequestKind

export interface WorkItem {
  /** `kind:id`, also the `?item=` that opens it. */
  key: string
  kind: WorkKind
  company: string
  country: string | null
  /** Whose work stands still until this is done: a company, or a colleague's id. */
  waiting: { name: string; reference: string } | { colleague: string }
  since: string
  assignedTo: string | null
  gaps: readonly InformationGap[]
  to: string
}

/** What holds a decision or a policyholder comes before a colleague's request. */
const RANK: Record<WorkKind, number> = { limit: 0, proposal: 1, buyer: 2, new_company: 3, statements_update: 3 }

export const itemLink = (key: string) => `/data?view=queue&item=${key}`

const LIVE_SUBMISSION = (status: string | undefined) => !['declined', 'withdrawn', 'bound'].includes(status ?? '')

export function workItems(input: {
  requests: readonly EntityRequest[]
  buyers: readonly UnidentifiedBuyer[]
  proposals: readonly BuyerProposal[]
  limits: readonly QueueRow[]
  /** Names of companies a request already points at. */
  nameOf: (id: string) => string | undefined
}): WorkItem[] {
  const items: WorkItem[] = [
    ...input.limits
      .filter((l) => l.status === 'information_gathering')
      .map((l): WorkItem => ({
        key: `limit:${l.request_id}`,
        kind: 'limit',
        company: l.buyer_name,
        country: l.buyer_country,
        waiting: { name: '', reference: `${Number(l.requested_amount)} ${l.currency_code}` },
        since: l.submitted_at ?? '',
        assignedTo: null,
        gaps: (l.information_gaps ?? []) as InformationGap[],
        to: itemLink(`limit:${l.request_id}`),
      })),
    ...input.proposals.map((p): WorkItem => ({
      key: `proposal:${p.id}`,
      kind: 'proposal',
      company: p.proposed_name,
      country: p.proposed_country_code,
      waiting: { name: p.policies?.legal_entities?.name ?? '', reference: p.policies?.policy_number ?? '' },
      since: p.created_at,
      assignedTo: null,
      gaps: [],
      to: itemLink(`proposal:${p.id}`),
    })),
    ...input.buyers
      .filter((b) => LIVE_SUBMISSION(b.insurance_requests?.status))
      .map((b): WorkItem => ({
        key: `buyer:${b.id}`,
        kind: 'buyer',
        company: b.proposed_name ?? '',
        country: null,
        waiting: { name: b.insurance_requests?.legal_entities?.name ?? '', reference: b.insurance_requests?.request_number ?? '' },
        since: b.created_at,
        assignedTo: null,
        gaps: [],
        to: itemLink(`buyer:${b.id}`),
      })),
    ...input.requests
      .filter((r) => isOpen(r.status))
      .map((r): WorkItem => ({
        key: `request:${r.id}`,
        kind: r.kind,
        company: r.requested_name ?? (r.entity_id ? input.nameOf(r.entity_id) : undefined) ?? r.request_number,
        country: r.country_code,
        waiting: { colleague: r.requested_by },
        since: r.created_at,
        assignedTo: r.assigned_to,
        gaps: [],
        to: `/data/requests/${r.id}`,
      })),
  ]
  return items.sort((a, b) => RANK[a.kind] - RANK[b.kind] || a.since.localeCompare(b.since) || a.key.localeCompare(b.key))
}

/** Mine: what is addressed to me, and what is the desk's until someone does it. */
export function myWork(items: readonly WorkItem[], me: string | undefined): WorkItem[] {
  return items.filter((i) => i.assignedTo === null || i.assignedTo === me)
}

export function parseItem(value: string | null): { kind: 'limit' | 'proposal' | 'buyer'; id: string } | null {
  const [kind, id] = (value ?? '').split(':')
  return id && (kind === 'limit' || kind === 'proposal' || kind === 'buyer') ? { kind, id } : null
}
