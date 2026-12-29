/** Small pieces shared by the list, the case, the claim and the portal. */

import { Scale } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { useAuth } from '../../auth/AuthContext'
import { canAccessPath } from '../../components/layout/navigation'
import { Badge, Button, Card, SectionTitle } from '../../components/ui'
import type { BadgeTone } from '../../components/ui'
import { todayIso } from '../../components/ui/dateEntry'
import { formatAmount, formatDate } from '../../lib/format'
import { useCollections } from './api'
import { OpenCollectionDialog } from './dialogs'
import type { CollectionTarget } from './dialogs'
import { attentionOf, mayCollect } from './model'
import type { Attention, CollectionCase, CollectionOutcome, CollectionStage } from './model'

const ATTENTION_TONE: Record<Attention, BadgeTone> = { limitation: 'neg', plan: 'neg', late: 'warn', silent: 'warn' }

export function StageBadge({ stage, outcome }: { stage: CollectionStage; outcome: CollectionOutcome | null }) {
  const { t } = useTranslation()
  return outcome ? (
    <Badge tone={outcome === 'paid' ? 'pos' : 'neutral'}>{t(`collection.outcomes.${outcome}`)}</Badge>
  ) : (
    <Badge tone="accent">{t(`collection.stages.${stage}`)}</Badge>
  )
}

export function AttentionBadges({ item }: { item: CollectionCase }) {
  const { t } = useTranslation()
  return attentionOf(item, todayIso()).map((k) => (
    <Badge key={k} tone={ATTENTION_TONE[k]}>
      {t(`collection.attention.${k}`)}
    </Badge>
  ))
}

/** Beside a claim or an overdue notification: its case, or the way to open
 * one. */
export function CollectionCard({ target, mayOpen }: { target: CollectionTarget; mayOpen: boolean }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const { roles } = useAuth()
  const { data } = useCollections()
  const [opening, setOpening] = useState(false)
  const own = (data ?? []).filter((c) =>
    target.claimId ? c.claim_id === target.claimId : c.overdue_notification_id === target.notificationId,
  )
  const c = own.find((x) => !x.closed_at) ?? own[0]
  const open = mayOpen && mayCollect(roles) && !own.some((x) => !x.closed_at)
  if (!data || (!c && !open)) return null
  return (
    <Card className="p-5" data-collection-card>
      <SectionTitle className="mb-3" actions={c && <StageBadge stage={c.stage} outcome={c.outcome} />}>
        {t('collection.card.title')}
      </SectionTitle>
      {c ? (
        <div className="flex flex-col gap-2 text-small text-slate-700">
          <p>
            {t('collection.card.collected', {
              amount: formatAmount(c.collected, locale),
              debt: `${formatAmount(c.debt, locale)} ${c.currency_code}`,
            })}
          </p>
          {c.next_on && (
            <p className="wrap-anywhere">
              {t('collection.card.next', { date: formatDate(c.next_on, locale) })}
              {c.next_action && ` · ${c.next_action}`}
            </p>
          )}
          <p className="flex flex-wrap gap-2 empty:hidden">
            <AttentionBadges item={c} />
          </p>
          {canAccessPath(roles, '/claims') && (
            <Link to={`/claims/collection/${c.id}`} className="font-medium text-accent-700 hover:underline">
              {t('collection.card.open', { number: c.case_number })}
            </Link>
          )}
        </div>
      ) : (
        <p className="text-small text-slate-600">{t('collection.card.none')}</p>
      )}
      {open && (
        <Button variant="secondary" className="mt-4 w-full" onClick={() => setOpening(true)}>
          <Scale aria-hidden />
          {t('collection.open.submit')}
        </Button>
      )}
      {opening && <OpenCollectionDialog target={target} onClose={() => setOpening(false)} />}
    </Card>
  )
}
