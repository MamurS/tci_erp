/** On the company's card: the policies it brokers and the policies whose
 * claims are paid to it. */

import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { Card, SectionTitle } from '../../components/ui'
import { todayIso } from '../../components/ui/dateEntry'
import { formatPercent } from '../../lib/format'
import { usePolicies } from '../policies/api'
import { useBrokers, usePayees } from './api'
import { byState, pctDigits } from './model'

export function EntityParties({ entityId }: { entityId: string }) {
  const { t, i18n } = useTranslation()
  const { data: brokers } = useBrokers({ entityId })
  const { data: payees } = usePayees({ entityId })
  const { data: policies } = usePolicies()
  const today = todayIso()
  const policyOf = (id: string | null) => policies?.find((p) => p.id === id)
  const lists = [
    {
      key: 'broker' as const,
      rows: byState((brokers ?? []).filter((b) => b.policy_id), today).current.map((b) => ({
        id: b.id,
        policy: policyOf(b.policy_id),
        note: formatPercent(b.commission_pct / 100, i18n.language, pctDigits(b.commission_pct)),
      })),
    },
    {
      key: 'payee' as const,
      rows: byState(payees ?? [], today).current.map((p) => ({
        id: p.id,
        policy: policyOf(p.policy_id),
        note: p.all_buyers ? t('parties.payee.all') : p.buyers.map((b) => b.name).join(', '),
      })),
    },
  ].filter((l) => l.rows.length > 0)
  if (!lists.length) return null
  return (
    <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
      {lists.map((l) => (
        <Card key={l.key} className="p-5">
          <SectionTitle className="mb-2">{t(`parties.${l.key}.onCard`)}</SectionTitle>
          <ul className="divide-y divide-slate-100">
            {l.rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 text-small">
                <Link
                  to={`/policies/${r.policy?.id ?? ''}?tab=parties`}
                  className="min-w-0 font-medium wrap-anywhere text-accent-700 hover:underline"
                >
                  {r.policy?.policy_number} · {r.policy?.legal_entities?.name}
                </Link>
                <span className="text-slate-600">{r.note}</span>
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </div>
  )
}
