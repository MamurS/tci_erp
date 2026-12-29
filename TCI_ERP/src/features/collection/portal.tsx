/** What the policyholder reads about collecting its debt (0142): the stage,
 * who conducts it, the plan and the steps marked for it. */

import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { Card, SectionTitle } from '../../components/ui'
import { formatAmount, formatDate } from '../../lib/format'
import { tci } from '../../lib/supabase'
import { Journal } from './Journal'
import type { CollectionOutcome, CollectionStage, CollectionStep, Conductor } from './model'
import { StageBadge } from './parts'

interface MyCollection {
  id: string
  case_number: string
  claim_id: string | null
  overdue_notification_id: string | null
  debtor_name: string
  currency_code: string
  stage: CollectionStage
  conducted_by: Conductor
  agent_name: string | null
  closed_at: string | null
  outcome: CollectionOutcome | null
  debt: number
  collected: number
  remaining: number
  plan: { due_on: string; amount: number }[]
  steps: Pick<CollectionStep, 'id' | 'kind' | 'happened_on' | 'note' | 'amount' | 'detail'>[]
}

export function useMyCollections() {
  return useQuery({
    queryKey: ['portal', 'collections'],
    queryFn: async (): Promise<MyCollection[]> => {
      const { data, error } = await tci().rpc('client_collections')
      if (error) throw error
      return (data ?? []) as MyCollection[]
    },
  })
}

/** The cases of a claim, or those opened before one. */
export function MyCollections({ claimId }: { claimId?: string }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const { data } = useMyCollections()
  const rows = (data ?? []).filter((c) => (claimId ? c.claim_id === claimId : c.claim_id === null))
  return rows.map((c) => (
    <Card key={c.id} className="p-5" data-my-collection>
      <SectionTitle
        className="mb-3"
        hint={claimId ? undefined : c.debtor_name}
        actions={<StageBadge stage={c.stage} outcome={c.outcome} />}
      >
        {t('collection.portal.title')}
      </SectionTitle>
      <p className="mb-1 text-small text-slate-700">
        {t('collection.card.collected', {
          amount: formatAmount(c.collected, locale),
          debt: `${formatAmount(c.debt, locale)} ${c.currency_code}`,
        })}
      </p>
      <p className="mb-4 text-small text-slate-700">
        {t('collection.portal.by', { who: c.agent_name ?? t(`collection.portal.${c.conducted_by === 'policyholder' ? 'policyholder' : 'insurer'}`) })}
      </p>
      {c.plan.length > 0 && (
        <p className="mb-4 text-small text-slate-700">
          {t('collection.plan.heading')}:{' '}
          {c.plan
            .map((p) => `${formatDate(p.due_on, locale)} — ${formatAmount(p.amount, locale)} ${c.currency_code}`)
            .join('; ')}
        </p>
      )}
      <Journal portal currency={c.currency_code} steps={c.steps.map((s) => ({ ...s, shared: true }))} />
    </Card>
  ))
}
