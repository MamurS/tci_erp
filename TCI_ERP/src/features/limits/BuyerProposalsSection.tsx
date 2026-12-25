/** Buyer proposals from the portal (migration 0025).
 *
 * A client asked for a limit on a company we do not have in the registry.
 * Resolving one either points at a company that turns out to exist already,
 * or creates it — and either way raises the real limit request, so from that
 * point the request is indistinguishable from one a colleague typed. The
 * client never writes tci.legal_entities; this is the queue that feeds it. */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useAuth } from '../../auth/AuthContext'
import {
  actionsCol,
  Badge,
  Button,
  COL,
  EmptyState,
  RowActions,
  Spinner,
  Table,
} from '../../components/ui'
import { EM_DASH, formatAmount, formatMoment } from '../../lib/format'
import { hasRole } from '../../lib/roles'
import { useBuyerProposals } from '../data/api'
import { ProposalModal } from '../data/ProposalModal'
import type { BuyerProposal } from '../data/worklist'

export function BuyerProposalsSection() {
  const { t, i18n } = useTranslation()
  const { roles } = useAuth()
  const { data: proposals, isLoading } = useBuyerProposals()
  const [resolving, setResolving] = useState<BuyerProposal | null>(null)

  const canResolve = hasRole(
    roles,
    'information_manager',
    'sales',
    'credit_underwriter',
  )

  if (isLoading) return <Spinner label={t('common.loading')} />

  if (!proposals?.length) {
    return (
      <EmptyState
        title={t('limits.proposals.empty')}
        hint={t('limits.proposals.emptyHint')}
      />
    )
  }

  return (
    <>
      <Table yields={[4, 1]} fillMin="14rem" columns={[COL.fill, COL.regNumber, COL.code, COL.money, COL.moment, actionsCol(['resolveProposal'])]}>
        <thead>
          <tr>
            <th>{t('limits.proposals.proposedName')}</th>
            <th>{t('limits.proposals.registrationNumber')}</th>
            <th>{t('limits.proposals.policy')}</th>
            <th className="num">{t('limits.fields.requestedAmount')}</th>
            <th>{t('limits.proposals.asked')}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {proposals.map((proposal) => (
            <tr key={proposal.id}>
              <td className="font-medium text-slate-800">
                <span className="flex min-w-0 flex-wrap items-center gap-2 whitespace-normal">
                  {proposal.proposed_name}
                  <Badge tone="warn">{t('limits.proposals.fromClient')}</Badge>
                </span>
              </td>
              <td className="num text-slate-500">
                {proposal.proposed_registration_number ?? EM_DASH}
              </td>
              <td className="num text-slate-500">
                {proposal.policies?.policy_number ?? EM_DASH}
              </td>
              <td className="num">
                {formatAmount(proposal.requested_amount, i18n.language)}{' '}
                {proposal.currency_code}
              </td>
              <td className="text-slate-500">
                {formatMoment(proposal.created_at, i18n.language)}
              </td>
              <RowActions>
                <Button
                  size="sm"
                  disabled={!canResolve}
                  onClick={() => setResolving(proposal)}
                >
                  {t('limits.proposals.resolve')}
                </Button>
              </RowActions>
            </tr>
          ))}
        </tbody>
      </Table>

      {resolving && (
        <ProposalModal proposal={resolving} onClose={() => setResolving(null)} />
      )}
    </>
  )
}
