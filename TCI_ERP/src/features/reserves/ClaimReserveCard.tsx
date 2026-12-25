/** The reserve held for one claim, beside its case panel: what the Regulation
 * asks, what we expect to pay, and the claims desk's own estimate. */

import { PencilLine } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useAuth } from '../../auth/AuthContext'
import { Badge, Button, Card, SectionTitle } from '../../components/ui'
import { todayIso } from '../../components/ui/dateEntry'
import { formatAmount, formatDate } from '../../lib/format'
import { useClaimPosition } from '../claims/api'
import type { Claim } from '../claims/types'
import { useClaimEstimates, useReservePosition } from './api'
import { EstimateModal } from './EstimateModal'
import { lossRows, mayEstimate, takesLossEstimate } from './model'

export function ClaimReserveCard({ claim }: { claim: Claim }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const { actingRole } = useAuth()
  const { data } = useReservePosition(todayIso())
  const { data: estimates } = useClaimEstimates(claim.id)
  const paid = Number(useClaimPosition(claim.id).data?.paid_total ?? 0)
  const [open, setOpen] = useState(false)
  if (claim.status === 'draft' || claim.status === 'withdrawn' || !data) return null
  const row = lossRows(data.filter((l) => l.claim_id === claim.id))[0]
  const money = (v: number) => `${formatAmount(v, locale, 2)} ${claim.currency_code}`
  const latest = estimates?.[0]
  const editable = mayEstimate(actingRole) && (takesLossEstimate(claim.status) || (paid > 0 && claim.status !== 'closed'))
  if (!row && !latest && !editable) return null
  return (
    <Card className="p-5" data-claim-reserve>
      <SectionTitle
        className="mb-3"
        actions={row && <Badge tone={row.line.basis === 'handler' ? 'accent' : 'neutral'}>{t(`reserves.lineBasis.${row.line.basis}`)}</Badge>}
      >
        {t('reserves.claim.title')}
      </SectionTitle>
      <dl className="flex flex-col gap-3 text-small">
        <Fact label={t('reserves.basis.estimate')} value={money(row?.line.estimate ?? 0)} strong />
        <Fact label={t('reserves.basis.statutory')} value={money(row?.line.statutory ?? 0)} />
        {!!row?.line.ceded_estimate && <Fact label={t('reserves.columns.ceded')} value={money(row.line.ceded_estimate)} />}
        {!!row?.recovery && <Fact label={t('reserves.components.recovery')} value={money(row.recovery)} />}
      </dl>
      {latest && (
        <p className="mt-4 border-t border-slate-100 pt-3 text-small text-slate-700 wrap-anywhere">
          {latest.reason}
          <span className="block text-caption text-slate-500">{formatDate(latest.created_at, locale)}</span>
        </p>
      )}
      {editable && (
        <Button variant="secondary" className="mt-4 w-full" onClick={() => setOpen(true)}>
          <PencilLine />
          {t('reserves.claim.edit')}
        </Button>
      )}
      {open && <EstimateModal claim={claim} paid={paid} latest={latest ?? null} onClose={() => setOpen(false)} />}
    </Card>
  )
}

function Fact({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
      <dt className="text-slate-600">{label}</dt>
      <dd className={`tabular-nums ${strong ? 'text-lead font-semibold text-slate-800' : 'text-slate-800'}`}>{value}</dd>
    </div>
  )
}
