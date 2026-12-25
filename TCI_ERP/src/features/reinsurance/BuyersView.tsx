/** Each buyer's risk split between the treaties and us; what stays with us
 * against the programme's intent comes first, with its reason and the way
 * out — a special acceptance agreed with the reinsurers. */

import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useAuth } from '../../auth/AuthContext'
import { usePageSearch } from '../../components/layout/usePageSearch'
import {
  Button,
  Callout,
  COL,
  CountryFlag,
  EmptyState,
  LinkRow,
  SkeletonRows,
  Table,
  Truncate,
  ViewBar,
  labelCol,
} from '../../components/ui'
import { formatAmount, formatCompact } from '../../lib/format'
import { searchRows } from '../../lib/pageSearch'
import { AcceptanceModal } from './AcceptanceModal'
import { useBuyerRetentions, useTreaties } from './api'
import { attentionReason, byAttention, mayWriteReinsurance } from './model'
import type { BuyerRetention } from './model'
import { SplitBar, SplitLegend } from './parts'

export function BuyersView() {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const { actingRole } = useAuth()
  const { data, isLoading } = useBuyerRetentions()
  const { data: treaties } = useTreaties()
  const { query } = usePageSearch('reinsurance')
  const [accepting, setAccepting] = useState<BuyerRetention | null>(null)
  const writer =
    mayWriteReinsurance(actingRole) &&
    (treaties ?? []).some((r) => r.state === 'active' && r.kind !== 'stop_loss')
  const columns = [
    COL.fill,
    COL.pair,
    COL.moneyShort,
    ...(writer ? [labelCol('acceptAction')] : []),
  ]

  const rows = useMemo(
    () =>
      searchRows(byAttention(data ?? []), query, (r: BuyerRetention) => {
        const reason = attentionReason(r)
        return [
          r.entity_name,
          r.country_code ?? '',
          reason ? t(`reinsurance.reasons.${reason}`) : '',
        ]
      }),
    [data, query, t],
  )
  const asking = rows.filter((r) => attentionReason(r) !== null).length
  const missing = (data ?? []).reduce((a, r) => a + r.missing_rates, 0)

  return (
    <div>
      <ViewBar hint={t('reinsurance.buyers.hint')} actions={<SplitLegend />} />
      {asking > 0 && (
        <Callout
          tone="warn"
          className="mb-4"
          title={t('reinsurance.buyers.asking', { count: asking })}
        >
          {t('reinsurance.buyers.askingHint')}
        </Callout>
      )}
      {missing > 0 && (
        <Callout
          tone="warn"
          className="mb-4"
          title={t('groups.preflight.missingRates', { count: missing })}
        />
      )}
      {!isLoading && !rows.length ? (
        <EmptyState
          pictogram={query.trim() ? 'search' : undefined}
          title={t(query.trim() ? 'common.noMatches' : 'reinsurance.buyers.empty')}
          hint={t(query.trim() ? 'common.noMatchesHint' : 'reinsurance.buyers.emptyHint')}
        />
      ) : (
        <Table id="reinsurance-buyers" columns={columns} stickyHead freezeFirst>
          <thead>
            <tr>
              <th>{t('reinsurance.columns.buyer')}</th>
              <th>{t('reinsurance.columns.split')}</th>
              <th className="num">{t('reinsurance.columns.net')}</th>
              {writer && <th aria-label={t('reinsurance.actions.accept')} />}
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <SkeletonRows columns={columns.length} />
            ) : (
              rows.map((r) => {
                const reason = attentionReason(r)
                return (
                  <LinkRow
                    key={r.entity_id}
                    to={`/entities/${r.entity_id}`}
                    className="transition-colors hover:bg-slate-50"
                  >
                    <td>
                      <span className="flex min-w-0 items-center gap-2">
                        {r.country_code && <CountryFlag code={r.country_code} />}
                        <Truncate
                          text={r.entity_name}
                          className="max-w-none font-medium text-slate-800"
                        />
                      </span>
                      {reason && (
                        <span className="block truncate text-caption font-medium text-warning-700">
                          {t(`reinsurance.reasons.${reason}`)}
                        </span>
                      )}
                    </td>
                    <td>
                      <SplitBar
                        quotaShare={r.quota_share_uzs}
                        excess={r.excess_uzs}
                        net={r.net_uzs}
                      />
                    </td>
                    <td
                      className="num font-semibold text-slate-800"
                      title={`${formatAmount(r.net_uzs, locale)} UZS`}
                    >
                      {formatCompact(r.net_uzs, locale)} UZS
                      <span className="block text-caption font-normal text-slate-500">
                        {t('reinsurance.columns.netOf', {
                          gross: formatCompact(r.gross_uzs, locale),
                        })}
                      </span>
                    </td>
                    {writer && (
                      <td data-actions>
                        {r.needs_acceptance && (
                          <Button size="sm" variant="secondary" onClick={() => setAccepting(r)}>
                            {t('reinsurance.actions.accept')}
                          </Button>
                        )}
                      </td>
                    )}
                  </LinkRow>
                )
              })
            )}
          </tbody>
        </Table>
      )}
      {accepting && (
        <AcceptanceModal
          entityId={accepting.entity_id}
          entityName={accepting.entity_name}
          onClose={() => setAccepting(null)}
        />
      )}
    </div>
  )
}
