/** «Ранние сигналы» (0132): the buyers we cover that got worse, the
 * unanswered first; a row opens what happened and the answer. */

import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'

import {
  Badge,
  COL,
  Card,
  Chips,
  EmptyState,
    LinkRow,
  SkeletonRows,
  Table,
  Truncate,
  ViewBar,
} from '../../../components/ui'
import { usePageSearch } from '../../../components/layout/usePageSearch'
import { formatDate } from '../../../lib/format'
import { searchRows } from '../../../lib/pageSearch'
import { Uzs } from '../workbench/parts'
import { AnswerDialog } from './AnswerDialog'
import { useBuyerWatchlist } from './api'
import { LEVEL_TONE, awaits, countByFilter, matchesFilter } from './model'
import type { SignalFilter, WatchedBuyer } from './model'
import { useSignalText } from './words'
import { BuyerGrade } from '../../entities/rating/BuyerGrade'

const COLUMNS = [COL.fill, COL.fill, COL.moneyShort, COL.review]
const FILTERS: readonly SignalFilter[] = ['all', 'new', 'act', 'watch', 'note']
/** Sentences shown in a row; the rest are counted. */
const SHOWN = 2

export function SignalsView() {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const text = useSignalText()
  const [params, setParams] = useSearchParams()
  const { data, isLoading, isError } = useBuyerWatchlist()
  const { query } = usePageSearch('limits')
  const [filter, setFilter] = useState<SignalFilter>('all')

  const all = useMemo(() => data ?? [], [data])
  const counts = countByFilter(all)
  const rows = searchRows(
    all.filter((r) => matchesFilter(r, filter)),
    query,
    (r: WatchedBuyer) => [
      r.name,
      r.country_code,
      r.grade ?? '',
      t(`limits.signals.levels.${r.level}`),
      ...r.signals.map((s) => t(`limits.signals.names.${s.key}`)),
    ],
  )
  const open = all.find((r) => r.entity_id === params.get('buyer'))
  const close = () =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        next.delete('buyer')
        return next
      },
      { replace: true },
    )
  const narrowed = query.trim() !== '' || filter !== 'all'

  return (
    <div>
      <ViewBar hint={t('limits.signals.hint')} />
      {all.length > 0 && (
        <div className="mb-4">
          <Chips
            label={t('limits.signals.filter')}
            value={filter}
            onChange={setFilter}
            options={FILTERS.filter((f) => f === 'all' || counts[f] > 0 || f === filter).map((f) => ({
              key: f,
              label: `${t(`limits.signals.filters.${f}`)} · ${counts[f]}`,
            }))}
          />
        </div>
      )}
      {!isLoading && !rows.length ? (
        <Card className="p-6">
          <EmptyState
            pictogram={narrowed ? 'search' : undefined}
            title={t(isError ? 'common.loadFailed' : narrowed ? 'common.noMatches' : 'limits.signals.empty')}
            hint={isError ? undefined : t(narrowed ? 'common.noMatchesHint' : 'limits.signals.emptyHint')}
          />
        </Card>
      ) : (
        <Table id="limit-signals" columns={COLUMNS} stickyHead freezeFirst>
          <thead>
            <tr>
              <th>{t('limits.fields.buyer')}</th>
              <th>{t('limits.signals.columns.happened')}</th>
              <th className="num">{t('limits.signals.columns.exposure')}</th>
              <th>{t('limits.signals.columns.answer')}</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <SkeletonRows columns={COLUMNS.length} />
            ) : (
              rows.map((r) => (
                <LinkRow
                  key={r.entity_id}
                  to={`/limits?view=signals&buyer=${r.entity_id}`}
                  className="transition-colors hover:bg-slate-50"
                >
                  <td>
                    <Truncate text={r.name} className="max-w-none font-medium" />
                    <span className="mt-1 flex flex-wrap items-center gap-2">
                      <Badge tone={LEVEL_TONE[r.level]}>{t(`limits.signals.levels.${r.level}`)}</Badge>
                      {r.grade && <BuyerGrade entityId={r.entity_id} grade={r.grade} size="sm" />}
                    </span>
                  </td>
                  <td className="whitespace-normal">
                    {r.signals.slice(0, SHOWN).map((s) => (
                      <span key={s.key} className={`block ${s.new ? 'font-medium text-slate-800' : 'text-slate-600'}`}>
                        {text(s)}
                      </span>
                    ))}
                    {r.signals.length > SHOWN && (
                      <span className="block text-caption text-slate-500">
                        {t('limits.signals.more', { count: r.signals.length - SHOWN })}
                      </span>
                    )}
                  </td>
                  <td className="num">
                    <Uzs value={r.exposure_uzs} />
                    <span className="block text-caption text-slate-500">
                      {t('limits.signals.holders', { count: r.policyholders_count })}
                    </span>
                  </td>
                  <td>
                    {awaits(r) ? (
                      <span className="font-medium text-slate-800">{t('limits.signals.waits')}</span>
                    ) : r.last_review ? (
                      <>
                        <span className="block">{t(`limits.signals.outcomes.${r.last_review.outcome}.short`)}</span>
                        <span className="block text-caption text-slate-500">
                          {r.last_review.next_on
                            ? t('limits.signals.until', { date: formatDate(r.last_review.next_on, locale) })
                            : formatDate(r.last_review.at, locale)}
                        </span>
                      </>
                    ) : (
                      <span className="text-slate-500">{t('limits.signals.notNeeded')}</span>
                    )}
                  </td>
                </LinkRow>
              ))
            )}
          </tbody>
        </Table>
      )}
      {open && <AnswerDialog key={open.entity_id} buyer={open} onClose={close} />}
    </div>
  )
}
