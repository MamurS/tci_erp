/** «Взыскание» of «Претензии»: every debt we collect, the ones that ask for a
 * step first. */

import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { usePageSearch } from '../../components/layout/usePageSearch'
import {
  COL,
  Callout,
  Card,
  EmptyState,
  LinkRow,
  Segmented,
  SkeletonRows,
  Table,
  Truncate,
  ViewBar,
  labelCol,
} from '../../components/ui'
import { todayIso } from '../../components/ui/dateEntry'
import { EM_DASH, formatAmount, formatDate } from '../../lib/format'
import { searchRows } from '../../lib/pageSearch'
import { useCollections } from './api'
import { casesToWork } from './model'
import type { CollectionCase } from './model'
import { AttentionBadges, StageBadge } from './parts'

const COLUMNS = [COL.fill, labelCol('collectionStage'), COL.fill, COL.money, COL.date]

export function CollectionsView() {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const { data, isLoading, isError } = useCollections()
  const [scope, setScope] = useState<'open' | 'closed'>('open')
  const { query } = usePageSearch('claims')
  const rows = useMemo(() => {
    const all = data ?? []
    const list = scope === 'open' ? casesToWork(all, todayIso()) : all.filter((c) => c.closed_at)
    return searchRows(list, query, (c: CollectionCase) => [
      c.debtor_name,
      c.case_number,
      c.policyholder_name,
      c.policy_number,
      c.claim_number,
      c.agent_name,
      t(`collection.stages.${c.stage}`),
    ])
  }, [data, scope, query, t])
  const searching = query.trim() !== ''
  return (
    <div>
      <ViewBar
        hint={t('collection.list.hint')}
        actions={
          <Segmented
            ariaLabel={t('collection.list.scope')}
            value={scope}
            onChange={(v) => setScope(v as 'open' | 'closed')}
            options={(['open', 'closed'] as const).map((key) => ({ key, label: t(`collection.list.${key}`) }))}
          />
        }
      />
      {isError ? (
        <Callout tone="neg" title={t('common.loadFailed')} />
      ) : !isLoading && rows.length === 0 ? (
        <Card className="p-6">
          <EmptyState
            pictogram={searching ? 'search' : 'claims'}
            title={t(searching ? 'common.noMatches' : `collection.list.empty_${scope}`)}
            hint={t(searching ? 'common.noMatchesHint' : 'collection.list.emptyHint')}
          />
        </Card>
      ) : (
        <Table id="collections" columns={COLUMNS} yields={[2]} stickyHead freezeFirst>
          <thead>
            <tr>
              <th>{t('collection.columns.debtor')}</th>
              <th>{t('collection.columns.stage')}</th>
              <th>{t('collection.columns.next')}</th>
              <th className="num">{t('collection.columns.remaining')}</th>
              <th>{t('collection.columns.limitation')}</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <SkeletonRows columns={COLUMNS.length} />
            ) : (
              rows.map((c) => (
                <LinkRow key={c.id} to={`/claims/collection/${c.id}`} className="transition-colors hover:bg-slate-50">
                  <td>
                    <Truncate text={c.debtor_name} className="max-w-none font-medium text-slate-800" />
                    <Truncate
                      text={`${c.case_number} · ${c.policyholder_name}`}
                      className="max-w-none text-caption text-slate-500"
                    />
                  </td>
                  <td>
                    <StageBadge stage={c.stage} outcome={c.outcome} />
                  </td>
                  <td>
                    <span className="block text-small wrap-anywhere whitespace-normal">
                      {c.next_on ? formatDate(c.next_on, locale) : !c.next_action && EM_DASH}
                      {c.next_action && `${c.next_on ? ' · ' : ''}${c.next_action}`}
                    </span>
                    <span className="mt-1 flex flex-wrap gap-1 empty:hidden">
                      <AttentionBadges item={c} />
                    </span>
                  </td>
                  <td className="num">
                    <span className="font-semibold text-slate-800">
                      {formatAmount(c.remaining, locale)} {c.currency_code}
                    </span>
                    <span className="block text-caption text-slate-500">
                      {t('collection.list.of', { amount: formatAmount(c.debt, locale) })}
                    </span>
                  </td>
                  <td className="whitespace-nowrap">{formatDate(c.limitation_on, locale)}</td>
                </LinkRow>
              ))
            )}
          </tbody>
        </Table>
      )}
    </div>
  )
}
