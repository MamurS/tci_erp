/** A buyer the policyholder named in the portal: identified, it raises their
 * limit request; rejected, it carries the reason. */

import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'

import { EM_DASH, formatAmount } from '../../lib/format'
import { tci } from '../../lib/supabase'
import { IdentifyModal } from './IdentifyModal'
import type { BuyerProposal } from './worklist'

export function ProposalModal({ proposal, stepper, onClose }: { proposal: BuyerProposal; stepper?: ReactNode; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const call = async (fn: string, args: Record<string, unknown>) => {
    const { error } = await tci().rpc(fn, { p_proposal_id: proposal.id, ...args })
    if (error) throw error
    for (const key of [['buyer-proposals'], ['limits'], ['limit-requests'], ['agenda', 'tasks'], ['data']])
      void queryClient.invalidateQueries({ queryKey: key })
  }
  return (
    <IdentifyModal
      name={proposal.proposed_name}
      country={proposal.proposed_country_code}
      registrationNumber={proposal.proposed_registration_number}
      stepper={stepper}
      from={
        <>
          <p>
            {t('limits.proposals.intro', {
              policyholder: proposal.policies?.legal_entities?.name ?? EM_DASH,
              policy: proposal.policies?.policy_number ?? EM_DASH,
            })}
          </p>
          <p className="mt-1">
            <strong className="num font-semibold text-slate-800">
              {formatAmount(proposal.requested_amount, i18n.resolvedLanguage ?? 'en')} {proposal.currency_code}
            </strong>
            {proposal.proposed_registration_number && ` · ${t('data.fields.registrationNumber')}: ${proposal.proposed_registration_number}`}
          </p>
          {proposal.justification && <p className="mt-1 text-slate-600">{proposal.justification}</p>}
        </>
      }
      onIdentify={(entityId) =>
        call('resolve_buyer_proposal', {
          p_entity_id: entityId,
          p_new_name: null,
          p_new_country: null,
          p_new_registration_number: null,
          p_new_legal_form: null,
        })
      }
      onReject={(reason) => call('reject_buyer_proposal', { p_reason: reason })}
      onClose={onClose}
    />
  )
}
