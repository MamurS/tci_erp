/** Admin › «Безопасность» › «Журнал просмотров» (0145): who opened, printed, exported or
 * downloaded what. People first — one press narrows the log to a person. */

import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'

import {
  Badge,
  Button,
  Callout,
  Card,
  COL,
  EmptyState,
  SectionTitle,
  Segmented,
  SkeletonRows,
  Table,
} from '../../components/ui'
import { accessPath } from '../../lib/access'
import type { AccessAction } from '../../lib/access'
import { EM_DASH, formatAmount, formatDate, formatMoment } from '../../lib/format'
import { EntityPicker } from '../entities/EntityPicker'
import { useAccessPeople, useAccessRows } from './api'
import type { AccessPerson, AccessRow } from './api'

const PERIODS = [1, 7, 30, 90]
const PEOPLE = [COL.fill, COL.count, '9rem', COL.count, COL.moment, '8rem']
const ROWS = [COL.moment, '14rem', '9rem', COL.fill, '11rem']
const ACTION_TONE: Record<AccessAction, 'neutral' | 'accent' | 'warn'> = {
  open: 'neutral',
  print: 'accent',
  export: 'warn',
  download: 'warn',
}

export function AccessTab() {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const [params, setParams] = useSearchParams()
  const asked = Number(params.get('days'))
  const filter = {
    days: PERIODS.includes(asked) ? asked : 30,
    person: params.get('person'),
    company: params.get('company'),
    filesOnly: params.get('files') === '1',
  }
  // From the address itself: `prev` is the last render's, and a second filter
  // pressed before the next render would undo the first.
  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(window.location.search)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }
  const people = useAccessPeople(filter.days)
  const rows = useAccessRows(filter)
  const shown = rows.data?.pages.flat() ?? []
  const unusual = (people.data ?? []).filter((p) => p.unusual?.length)
  const chosen = people.data?.find((p) => p.user_id === filter.person)

  if (people.isError || rows.isError) return <Callout tone="neg" title={t('accessLog.loadFailed')} />
  return (
    <div className="flex flex-col gap-5">
      <Card className="flex flex-col gap-4 p-5">
        <SectionTitle hint={t('accessLog.hint')}>{t('accessLog.title')}</SectionTitle>
        <div>
          <Segmented
            ariaLabel={t('accessLog.period')}
            value={String(filter.days)}
            options={PERIODS.map((d) => ({ key: String(d), label: d === 1 ? t('accessLog.today') : t('accessLog.days', { count: d }) }))}
            onChange={(key) => set('days', key)}
          />
        </div>
        {unusual.map((p) => (
          <Callout key={p.user_id} tone="warn" title={t('accessLog.unusual.title', { person: name(p) })}>
            {p.unusual!.slice(0, 3).map((d) => (
              <span key={d.day} className="block">
                {t('accessLog.unusual.day', {
                  date: formatDate(d.day, locale),
                  opened: d.opened,
                  files: d.files,
                  usual: formatAmount(d.usual, locale),
                })}
              </span>
            ))}
          </Callout>
        ))}
      </Card>

      <section className="flex flex-col gap-3">
        <SectionTitle>{t('accessLog.people.title')}</SectionTitle>
        {people.data?.length === 0 ? (
          <EmptyState title={t('accessLog.empty')} hint={t('accessLog.emptyHint')} />
        ) : (
          <Table id="access-people" columns={PEOPLE}>
            <thead>
              <tr>
                <th>{t('accessLog.fields.person')}</th>
                <th className="num text-right">{t('accessLog.fields.opened')}</th>
                <th className="num text-right">{t('accessLog.fields.companies')}</th>
                <th className="num text-right">{t('accessLog.fields.files')}</th>
                <th>{t('accessLog.fields.last')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {people.isLoading ? (
                <SkeletonRows columns={PEOPLE.length} />
              ) : (
                people.data?.map((p) => (
                  <tr key={p.user_id} data-access-person>
                    <td>
                      <Who row={p} />
                    </td>
                    <td className="num text-right">{p.opened}</td>
                    <td className="num text-right">{p.companies}</td>
                    <td className="num text-right">{p.files}</td>
                    <td>{formatMoment(p.last_at, locale)}</td>
                    <td>
                      <Button
                        size="sm"
                        variant="secondary"
                        aria-pressed={p.user_id === filter.person}
                        onClick={() => set('person', p.user_id === filter.person ? null : p.user_id)}
                      >
                        {t(p.user_id === filter.person ? 'accessLog.people.all' : 'accessLog.people.show')}
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </Table>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <SectionTitle>{chosen ? t('accessLog.log.titleOf', { person: name(chosen) }) : t('accessLog.log.title')}</SectionTitle>
        <div className="flex flex-wrap items-center gap-3">
          <div className="w-full sm:w-96">
            <EntityPicker
              value={filter.company}
              onChange={(id) => set('company', id)}
              placeholder={t('accessLog.log.company')}
              aria-label={t('accessLog.log.company')}
            />
          </div>
          <Segmented
            ariaLabel={t('accessLog.log.what')}
            value={filter.filesOnly ? 'files' : 'all'}
            options={[
              { key: 'all', label: t('accessLog.log.everything') },
              { key: 'files', label: t('accessLog.log.filesOnly') },
            ]}
            onChange={(key) => set('files', key === 'files' ? '1' : null)}
          />
        </div>
        {!rows.isLoading && shown.length === 0 ? (
          <EmptyState title={t('accessLog.empty')} hint={t('accessLog.emptyHint')} />
        ) : (
          <Table id="access-log" columns={ROWS}>
            <thead>
              <tr>
                <th>{t('accessLog.fields.at')}</th>
                <th>{t('accessLog.fields.person')}</th>
                <th>{t('accessLog.fields.action')}</th>
                <th>{t('accessLog.fields.object')}</th>
                <th className="num text-right">{t('accessLog.fields.network')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.isLoading ? (
                <SkeletonRows columns={ROWS.length} />
              ) : (
                shown.map((r) => (
                  <tr key={r.id} data-access-row={r.action}>
                    <td>{formatMoment(r.at, locale)}</td>
                    <td>
                      <Who row={r} />
                    </td>
                    <td>
                      <Badge tone={ACTION_TONE[r.action]}>{t(`accessLog.actions.${r.action}`)}</Badge>
                    </td>
                    <td>
                      <What row={r} />
                    </td>
                    <td className="num text-right text-slate-600">{r.ip_masked ?? EM_DASH}</td>
                  </tr>
                ))
              )}
            </tbody>
          </Table>
        )}
        {rows.hasNextPage && (
          <Button variant="secondary" className="self-center" loading={rows.isFetchingNextPage} onClick={() => void rows.fetchNextPage()}>
            {t('accessLog.log.more')}
          </Button>
        )}
      </section>
    </div>
  )
}

const name = (p: Pick<AccessPerson, 'person' | 'email'>) => p.person || p.email || EM_DASH

function Who({ row }: { row: Pick<AccessRow, 'person' | 'email' | 'role'> }) {
  const { t } = useTranslation()
  return (
    <>
      <span className="block font-semibold whitespace-normal text-slate-800">{name(row)}</span>
      {row.role && <span className="block text-caption whitespace-normal text-slate-600">{t(`roles.${row.role}`)}</span>}
    </>
  )
}

function What({ row }: { row: AccessRow }) {
  const { t } = useTranslation()
  const path = row.object_id ? accessPath(row.object_type, row.object_id) : null
  const title = row.label ?? row.file_name ?? EM_DASH
  const under = [t(`accessLog.types.${row.object_type}`), row.company, row.label ? row.file_name : null].filter(Boolean).join(' · ')
  return (
    <>
      <span className="block font-semibold break-words whitespace-normal text-slate-800">
        {path ? (
          <Link to={path} className="text-accent-700 hover:underline">
            {title}
          </Link>
        ) : title}
      </span>
      <span className="block text-caption break-words whitespace-normal text-slate-600">{under}</span>
    </>
  )
}
