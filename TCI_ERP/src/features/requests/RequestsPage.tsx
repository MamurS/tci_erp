/** Submissions queue: status tabs over tci.insurance_requests, grouped by
 * the department the ball is currently with. A registry (Table v2): the
 * person's row density and columns, the search marked in the rows. */

import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import {
  Badge,
  Button,
  COL,
  EmptyState,
  Highlight,
  labelCol,
  LinkRow,
  PageHeader,
  Segmented,
  SkeletonRows,
  Table,
  TableSettings,
  Tabs,
  Truncate,
} from '../../components/ui'
import { useAuth } from '../../auth/AuthContext'
import { usePageSearch } from '../../components/layout/usePageSearch'
import { searchRows } from '../../lib/pageSearch'
import { EM_DASH, formatAmount } from '../../lib/format'
import { useInsuranceRequests } from './api'
import { RequestFormModal } from './RequestFormModal'
import { canCreateSubmission, owningRole, requestAgeDays, statusTone } from './machine'
import { inTab, pipelineRow, QUEUE_TABS } from './pipeline'
import type { QueueTab } from './pipeline'
import { SubmissionBoard } from './SubmissionBoard'
import type { InsuranceRequestWithRefs } from './types'

/* The buyers count is sized for its header, not its digits: «BAYERLAR» is
   one word that cannot wrap. */
const COLUMNS = [COL.code, COL.fill, '7.5rem', COL.money, labelCol('requestStatus'), '12rem', COL.count]

export function RequestsPage() {
  const { t, i18n } = useTranslation()
  const { roles } = useAuth()
  const locale = i18n.resolvedLanguage ?? 'en'
  const [params, setParams] = useSearchParams()
  const asBoard = params.get('as') === 'board'

  const { data: requests, isLoading } = useInsuranceRequests()
  const [chosen, setTab] = useState<QueueTab | null>(null)
  // The one search (top bar, lib/pageSearch.ts).
  const { query: search, setQuery: setSearch } = usePageSearch('requests')
  const [createOpen, setCreateOpen] = useState(false)

  const rows = useMemo(() => (requests ?? []).map(pipelineRow), [requests])
  const count = (key: QueueTab) => rows.filter((r) => inTab(r.status, key, roles)).length
  // The list opens on this role's own turn, when there is anything in it.
  const tab: QueueTab = chosen ?? (count('turn') ? 'turn' : 'open')
  const filtered = useMemo(
    () =>
      searchRows(
        asBoard ? rows : rows.filter((r) => inTab(r.status, tab, roles)),
        search,
        (r) => [r.request_number, r.legal_entities?.name, r.status, t(`requests.statuses.${r.status}`)],
      ),
    [rows, asBoard, tab, roles, search, t],
  )
  const nowIso = new Date().toISOString()

  const tabs = QUEUE_TABS.map((key) => ({
    key,
    label: t(`requests.tabs.${key}`),
    count: key === 'turn' || key === 'open' ? count(key) || null : null,
  }))

  const columnLabels = [
    t('requests.fields.number'),
    t('requests.fields.applicant'),
    t('requests.fields.buyersCount'),
    t('requests.fields.requestedAmount'),
    t('requests.fields.status'),
    t('requests.fields.waitingOn'),
    t('requests.fields.ageDays'),
  ]
  const tableHead = (
    <thead>
      <tr>
        <th>{columnLabels[0]}</th>
        <th>{columnLabels[1]}</th>
        <th className="num">{columnLabels[2]}</th>
        <th className="num">{columnLabels[3]}</th>
        <th>{columnLabels[4]}</th>
        <th>{columnLabels[5]}</th>
        <th className="num">{columnLabels[6]}</th>
      </tr>
    </thead>
  )

  return (
    <div>
      <PageHeader
        band
        title={t('nav.requests')}
        subtitle={t('requests.subtitle')}
        actions={
          canCreateSubmission(roles) && (
            <Button onClick={() => setCreateOpen(true)}>{t('requests.actions.create')}</Button>
          )
        }
      />

      {!asBoard && <Tabs tabs={tabs} active={tab} onChange={(key) => setTab(key as QueueTab)} />}

      {/* Searching is the top-bar field's; the table's settings stay here. */}
      <div className="mt-4 mb-4 flex min-h-9 flex-wrap items-center justify-end gap-2">
        <Segmented
          value={asBoard ? 'board' : 'list'}
          onChange={(key) => setParams(key === 'board' ? { as: 'board' } : {}, { replace: true })}
          ariaLabel={t('requests.board.label')}
          options={[
            { key: 'list', label: t('requests.board.list') },
            { key: 'board', label: t('requests.board.stages') },
          ]}
        />
        {!asBoard && <TableSettings table="requests" columns={columnLabels} />}
      </div>

      <div data-tour="requests-queue">
        {isLoading ? (
          <Table id="requests" yields={[6, 5, 2]} columns={COLUMNS}>
            {tableHead}
            <tbody>
              <SkeletonRows columns={COLUMNS.length} />
            </tbody>
          </Table>
        ) : filtered.length === 0 ? (
          // A search that found nothing says so, and offers to clear it.
          search.trim() ? (
            <EmptyState
              pictogram="search"
              title={t('common.noMatches')}
              hint={t('common.noMatchesHint')}
              action={
                <Button variant="secondary" onClick={() => setSearch('')}>
                  {t('common.resetFilters')}
                </Button>
              }
            />
          ) : (
            <EmptyState pictogram="inbox" title={t(tab === 'turn' ? 'requests.turnEmpty' : 'requests.queueEmpty')} hint={t('requests.queueEmptyHint')} />
          )
        ) : asBoard ? (
          <SubmissionBoard rows={filtered} />
        ) : (
          <Table id="requests" yields={[6, 5, 2]} columns={COLUMNS} stickyHead freezeFirst>
            {tableHead}
            <tbody>
              {filtered.map((r) => (
                // The row opens the submission; the applicant opens the company.
                <LinkRow key={r.id} to={`/requests/${r.id}`} className="transition-colors hover:bg-slate-50">
                  <td className="font-medium whitespace-nowrap text-slate-800 tabular-nums">
                    <Highlight text={r.request_number} query={search} />
                  </td>
                  <td className="text-slate-700">
                    <Truncate text={r.legal_entities?.name} className="max-w-none">
                      {r.legal_entities?.name ? (
                        <Link to={`/entities/${r.entity_id}`} className="text-accent-600 hover:text-accent-500">
                          <Highlight text={r.legal_entities.name} query={search} />
                        </Link>
                      ) : (
                        EM_DASH
                      )}
                    </Truncate>
                  </td>
                  <td className="num">{r.insurance_request_buyers?.length ?? 0}</td>
                  <td className="num whitespace-nowrap">
                    {r.requested ? `${formatAmount(r.requested, locale)} ${r.currency_code ?? ''}`.trim() : EM_DASH}
                  </td>
                  <td>
                    <Badge tone={statusTone(r.status)}>{t(`requests.statuses.${r.status}`)}</Badge>
                  </td>
                  <td className="text-slate-500">
                    <WaitingOn request={r} />
                  </td>
                  <td>
                    <AgeCell days={requestAgeDays(r.submitted_at, nowIso)} />
                  </td>
                </LinkRow>
              ))}
            </tbody>
          </Table>
        )}
      </div>

      <RequestFormModal open={createOpen} onClose={() => setCreateOpen(false)} />
    </div>
  )
}

function WaitingOn({ request }: { request: InsuranceRequestWithRefs }) {
  const { t } = useTranslation()
  const role = owningRole(request.status)
  if (!role) return <span className="text-slate-500">{EM_DASH}</span>
  return <span className="whitespace-normal">{t(`roles.${role}`)}</span>
}

function AgeCell({ days }: { days: number | null }) {
  if (days === null) return <span className="num block text-slate-500">{EM_DASH}</span>
  return <span className={`num block ${days > 10 ? 'text-warn-500' : ''}`}>{days}</span>
}
