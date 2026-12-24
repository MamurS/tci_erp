/** The submissions list and the board of stages, pure. */

import { hasRole } from '../../lib/roles'
import type { UserRole } from '../../lib/roles'
import { REQUEST_STAGES, stageIndex } from './caseFile'
import type { RequestStage } from './caseFile'
import { owningRole } from './machine'
import type { InsuranceRequestStatus, InsuranceRequestWithRefs } from './types'

export const QUEUE_TABS = ['turn', 'open', 'withClient', 'closed'] as const
export type QueueTab = (typeof QUEUE_TABS)[number]

const CLOSED: readonly InsuranceRequestStatus[] = ['bound', 'declined', 'withdrawn']

/** The next step is this role's: its own stages, and the policy to issue —
 * commercial underwriting's — once the client has accepted. */
export function isOurTurn(status: InsuranceRequestStatus, roles: readonly UserRole[]): boolean {
  if (status === 'accepted') return hasRole(roles, 'commercial_underwriter')
  const role = owningRole(status)
  return role !== null && roles.includes(role)
}

export function inTab(status: InsuranceRequestStatus, tab: QueueTab, roles: readonly UserRole[]): boolean {
  switch (tab) {
    case 'turn':
      return isOurTurn(status, roles)
    case 'open':
      return !CLOSED.includes(status)
    case 'withClient':
      return status === 'client_review'
    case 'closed':
      return CLOSED.includes(status)
  }
}

export interface PipelineRow extends InsuranceRequestWithRefs {
  requested: number
  unidentified: number
}

export function pipelineRow(r: InsuranceRequestWithRefs): PipelineRow {
  const buyers = r.insurance_request_buyers ?? []
  return {
    ...r,
    requested: buyers.reduce((sum, b) => sum + Number(b.requested_amount ?? 0), 0),
    unidentified: buyers.filter((b) => b.resolution_status === 'pending_entity').length,
  }
}

/** Live submissions by stage, the longest waiting first. */
export function board(rows: readonly PipelineRow[]): { stage: RequestStage; rows: PipelineRow[] }[] {
  const live = rows.filter((r) => !CLOSED.includes(r.status))
  return REQUEST_STAGES.map((stage, i) => ({
    stage,
    rows: live
      .filter((r) => stageIndex(r.status) === i)
      .sort((a, b) => (a.submitted_at ?? a.created_at).localeCompare(b.submitted_at ?? b.created_at)),
  }))
}
