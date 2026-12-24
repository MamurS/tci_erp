/** The buyer package of a submission: one row per buyer with the requested
 * amount, where it stands, the effective limit (with the CREDIT and the
 * COMMERCIAL figure under it when commercial underwriting adjusted it, and
 * its conditions) and its release state. Sourced from
 * tci.v_effective_limits, which already applies the stage precedence
 * (commercial when present, else credit). Three columns, so the table fits
 * beside the case panel. */

import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import {
  Badge,
  Button,
  Card,
  COL,
  EmptyState,
  labelCol,
  SectionTitle,
  Table,
} from '../../components/ui'
import { EM_DASH, formatAmount } from '../../lib/format'
import { ReleaseBadge } from '../limits/ReleaseBadge'
import { EntityRiskBadges } from '../risk/integrationBadges'
import { useEffectiveLimits, useLimitRequests, useSalesWindowHours } from '../limits/api'
import { outcomeTone, statusTone as limitStatusTone } from '../limits/machine'
import { useAuth } from '../../auth/AuthContext'
import { EditPackageModal } from './EditPackageModal'
import { canEditPackage, resolutionTone } from './machine'
import type { InsuranceRequestWithRefs, RequestBuyerWithRefs } from './types'

export function BuyerPackageTable({
  request,
  buyers,
}: {
  request: InsuranceRequestWithRefs
  buyers: readonly RequestBuyerWithRefs[]
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'

  const { data: limits } = useEffectiveLimits({ insuranceRequestId: request.id })
  const { data: limitRequests } = useLimitRequests()
  const { data: windowHours } = useSalesWindowHours()
  const nowIso = new Date().toISOString()
  const { roles } = useAuth()
  const [editing, setEditing] = useState(false)
  const editable = canEditPackage(request.status, roles)

  const limitByEntity = useMemo(
    () => new Map((limits ?? []).map((l) => [l.entity_id, l])),
    [limits],
  )
  /** Open limit requests raised inside THIS submission, by buyer. */
  const openByEntity = useMemo(
    () =>
      new Map(
        (limitRequests ?? [])
          .filter((r) => r.insurance_request_id === request.id && r.status !== 'withdrawn')
          .map((r) => [r.entity_id, r]),
      ),
    [limitRequests, request.id],
  )

  // The package is in the submission's currency (requested amounts carry no
  // currency of their own); a limit states its own.
  const currency = request.currency_code ?? ''

  return (
    <Card className="p-5">
      <SectionTitle
        className="mb-3"
        hint={t('requests.package.hint')}
        actions={
          editable && (
            <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
              {t('requests.edit.open')}
            </Button>
          )
        }
      >
        {t('requests.buyerPackage')}
      </SectionTitle>

      {buyers.length === 0 ? (
        <EmptyState title={t('requests.noBuyersYet')} hint={t('requests.noBuyersHint')} />
      ) : (
        <Table columns={[COL.fill, labelCol('packageState'), COL.money]} fillMin="9rem">
          <thead>
            <tr>
              <th>{t('limits.fields.buyer')}</th>
              <th>{t('requests.package.state')}</th>
              <th className="num">{t('requests.package.limit')}</th>
            </tr>
          </thead>
          <tbody>
            {buyers.map((buyer) => {
              const limit = buyer.entity_id ? limitByEntity.get(buyer.entity_id) : undefined
              const openRequest = buyer.entity_id ? openByEntity.get(buyer.entity_id) : undefined
              const name = buyer.legal_entities?.name ?? buyer.proposed_name
              const noCover = limit && (limit.outcome === 'revoked' || limit.outcome === 'declined')
              return (
                <tr key={buyer.id}>
                  {/* The whole name, on two lines when long, its sector and
                      country badges after it (Prompt 31). */}
                  <td className="whitespace-normal">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="min-w-0 wrap-anywhere">
                        {buyer.entity_id ? (
                          <Link to={`/entities/${buyer.entity_id}`} className="font-medium text-accent-700 hover:underline">
                            {name ?? EM_DASH}
                          </Link>
                        ) : (
                          <span className="text-slate-800">{name ?? EM_DASH}</span>
                        )}
                      </span>
                      <EntityRiskBadges entityId={buyer.entity_id} />
                    </div>
                  </td>
                  {/* Where the buyer stands: the decision once there is one,
                      else the open limit request, else how far its
                      identification has got. */}
                  <td>
                    {limit ? (
                      // Whether the client has seen it stands under the decision:
                      // the table shares the page with the case panel.
                      <span className="flex flex-col items-start gap-1">
                        <Badge tone={outcomeTone(limit.outcome)}>{t(`limits.outcomes.${limit.outcome}`)}</Badge>
                        <ReleaseBadge compact facts={limit} salesWindowHours={windowHours ?? 24} nowIso={nowIso} />
                      </span>
                    ) : openRequest ? (
                      <Link to={`/limits/${openRequest.id}`}>
                        <Badge tone={limitStatusTone(openRequest.status)}>
                          {t(`limits.statuses.${openRequest.status}`)}
                        </Badge>
                      </Link>
                    ) : (
                      <Badge tone={resolutionTone(buyer.resolution_status)}>
                        {t(`requests.resolutions.${buyer.resolution_status}`)}
                      </Badge>
                    )}
                  </td>
                  {/* The effective limit (commercial when adjusted, else
                      credit), with both stages under it when they differ. */}
                  <td className="num">
                    {!limit || noCover || limit.approved_amount === null ? (
                      <span className="text-slate-500">{EM_DASH}</span>
                    ) : (
                      <>
                        <span className="font-semibold">{formatAmount(Number(limit.approved_amount), locale)}</span>
                        <span className="ml-1 text-slate-500">{limit.currency_code}</span>
                        {limit.conditions_count > 0 && (
                          <span
                            className="ml-2 text-warn-500"
                            title={t('limits.conditionsTooltip', { count: limit.conditions_count })}
                          >
                            ⚑ {limit.conditions_count}
                          </span>
                        )}
                        {limit.commercially_adjusted && (
                          <span className="block text-caption font-normal text-slate-500">
                            {t('limits.stagePair', {
                              credit: formatAmount(Number(limit.credit_amount), locale),
                              commercial: formatAmount(Number(limit.approved_amount), locale),
                            })}
                          </span>
                        )}
                      </>
                    )}
                    <span className="block text-caption font-normal whitespace-normal text-slate-500">
                      {t('requests.package.requested', {
                        amount: `${formatAmount(Number(buyer.requested_amount), locale)} ${currency}`.trim(),
                      })}
                      {buyer.requested_payment_terms_days !== null &&
                        ` · ${t('requests.package.days', { count: buyer.requested_payment_terms_days })}`}
                    </span>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </Table>
      )}
      {editing && (
        <EditPackageModal request={request} buyers={buyers} withLimitRequest={new Set(openByEntity.keys())} onClose={() => setEditing(false)} />
      )}
    </Card>
  )
}
