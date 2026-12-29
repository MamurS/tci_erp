/** Every rated buyer with the grade in force. */

import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge, Card, COL, EmptyState, GradeBadge, labelCol, LinkRow, Spinner, Table, Truncate, ViewBar } from '../../components/ui'
import { usePageSearch } from '../../components/layout/usePageSearch'
import { EM_DASH, formatAmount, formatDate } from '../../lib/format'
import { searchRows } from '../../lib/pageSearch'
import { EntityLink } from '../limits/workbench/parts'
import { useCountryName } from '../portfolio/useCountryName'
import { useCurrentRatings } from './api'

export function RegisterView() {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const countryName = useCountryName()
  const { query } = usePageSearch('ratings')
  const { data, isLoading } = useCurrentRatings()
  const rows = useMemo(
    () => searchRows(data ?? [], query, (r) => [r.buyer_name, countryName(r.buyer_country), r.grade]),
    [data, query, countryName],
  )

  return (
    <div>
      <ViewBar hint={t('ratings.register.hint')} />
      {isLoading ? (
        <Spinner />
      ) : !rows.length ? (
        <Card className="p-6">
          <EmptyState
            pictogram={query.trim() ? 'search' : undefined}
            title={t(query.trim() ? 'common.noMatches' : 'ratings.register.empty')}
            hint={t(query.trim() ? 'common.noMatchesHint' : 'ratings.register.emptyHint')}
          />
        </Card>
      ) : (
        <Table yields={[3, 6, 4]} columns={[COL.fill, COL.grade, '9rem', labelCol('ratingSource'), COL.date, labelCol('ratingState'), COL.count]}>
          <thead>
            <tr>
              <th>{t('limits.fields.buyer')}</th>
              <th>{t('portfolio.credit.rating')}</th>
              <th title={t('ratings.register.engineFull')}>{t('ratings.register.engine')}</th>
              <th>{t('ratings.register.source')}</th>
              <th>{t('portfolio.credit.ratedAt')}</th>
              <th>{t('ratings.register.state')}</th>
              <th className="num">{t('portfolio.credit.limits')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <LinkRow key={r.entity_id} to={`/entities/${r.entity_id}?tab=rating`}>
                <td>
                  <Truncate text={r.buyer_name} className="max-w-none">
                    <EntityLink id={r.entity_id} name={r.buyer_name} />
                  </Truncate>
                  <Truncate text={countryName(r.buyer_country)} className="max-w-none text-caption text-slate-500" />
                </td>
                <td>
                  <GradeBadge grade={r.grade} score={r.grade_score === null ? null : Number(r.grade_score)} size="sm" />
                </td>
                <td className="text-slate-600">{r.engine_grade ?? EM_DASH}</td>
                <td>{t(`ratings.sources.${r.group_capped ? 'group' : r.source}`)}</td>
                <td className="whitespace-nowrap text-slate-500">{formatDate(r.rated_at, locale)}</td>
                <td>
                  <Badge tone={r.confirmed_at ? 'pos' : 'warn'}>
                    {t(`ratings.states.${r.confirmed_at ? 'confirmed' : 'unconfirmed'}`)}
                  </Badge>
                </td>
                <td className="num">{formatAmount(r.limits_in_force, locale)}</td>
              </LinkRow>
            ))}
          </tbody>
        </Table>
      )}
    </div>
  )
}
