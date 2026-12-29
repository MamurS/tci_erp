/** The live auto decision thresholds; those that stopped working first. */

import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge, Card, COL, EmptyState, labelCol, LinkRow, Spinner, Table, Truncate, ViewBar } from '../../components/ui'
import { usePageSearch } from '../../components/layout/usePageSearch'
import { EM_DASH, formatAmount, formatDate } from '../../lib/format'
import { searchRows } from '../../lib/pageSearch'
import { adtNumber, adtStatusTone, isKnownReason } from '../limits/adt'
import { useAutoDecisionSettings } from '../limits/adtApi'
import { EntityLink } from '../limits/workbench/parts'
import { useCountryName } from '../portfolio/useCountryName'
import { useLiveAdts } from './api'
import { sortAdts } from './views'
import { BuyerGrade } from '../entities/rating/BuyerGrade'

export function AdtView() {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const countryName = useCountryName()
  const { query } = usePageSearch('ratings')
  const { data, isLoading } = useLiveAdts()
  const { data: settings } = useAutoDecisionSettings()
  const rows = useMemo(
    () => sortAdts(searchRows(data ?? [], query, (r) => [r.buyer_name, countryName(r.buyer_country), r.grade])),
    [data, query, countryName],
  )

  return (
    <div>
      <ViewBar hint={t(settings && !settings.enabled ? 'limits.adt.switchedOffBody' : 'ratings.adt.hint')} />
      {isLoading ? (
        <Spinner />
      ) : !rows.length ? (
        <Card className="p-6">
          <EmptyState
            pictogram={query.trim() ? 'search' : undefined}
            title={t(query.trim() ? 'common.noMatches' : 'ratings.adt.empty')}
            hint={t(query.trim() ? 'common.noMatchesHint' : 'ratings.adt.emptyHint')}
          />
        </Card>
      ) : (
        <Table yields={[5, 1]} columns={[COL.fill, COL.grade, COL.money, COL.count, labelCol('adtStatus'), COL.date]}>
          <thead>
            <tr>
              <th>{t('limits.fields.buyer')}</th>
              <th>{t('portfolio.credit.rating')}</th>
              <th className="num">{t('limits.adt.fields.maxAmount')}</th>
              <th className="num">{t('limits.adt.fields.used')}</th>
              <th>{t('limits.adt.fields.status')}</th>
              <th>{t('limits.adt.fields.setAt')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <LinkRow key={r.id} to={`/entities/${r.entity_id}?tab=rating&focus=adt`}>
                <td>
                  <Truncate text={r.buyer_name} className="max-w-none">
                    <EntityLink id={r.entity_id} name={r.buyer_name} />
                  </Truncate>
                  <Truncate
                    text={isKnownReason(r.suspended_reason) ? t(`limits.auto.reasons.${r.suspended_reason}`) : countryName(r.buyer_country)}
                    className="max-w-none text-caption text-slate-500"
                  />
                </td>
                <td>{r.grade ? <BuyerGrade entityId={r.entity_id} grade={r.grade} size="sm" /> : EM_DASH}</td>
                <td className="num">
                  {formatAmount(adtNumber(r.max_amount), locale)} {r.currency_code}
                </td>
                <td className="num">{t('limits.adt.usedOf', { used: r.used, total: r.total_count })}</td>
                <td>
                  <Badge tone={adtStatusTone(r.status)}>{t(`limits.adt.statuses.${r.status}`)}</Badge>
                </td>
                <td className="whitespace-nowrap text-slate-500">{formatDate(r.set_at, locale)}</td>
              </LinkRow>
            ))}
          </tbody>
        </Table>
      )}
    </div>
  )
}
