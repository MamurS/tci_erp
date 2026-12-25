/** Settling with the reinsurers: the quarters waiting for an account, what is
 * open with each reinsurer, and every account sent. */

import { FilePlus2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'

import { useAuth } from '../../auth/AuthContext'
import { usePageSearch } from '../../components/layout/usePageSearch'
import {
  Badge,
  Button,
  Card,
  COL,
  EmptyState,
  LinkRow,
  Panel,
  PanelGrid,
  SkeletonRows,
  Table,
  Truncate,
  ViewBar,
  labelCol,
} from '../../components/ui'
import { formatDate, formatPeriod } from '../../lib/format'
import { searchRows } from '../../lib/pageSearch'
import { openBalances } from './accounts'
import type { Account } from './accounts'
import { useAccounts, useAccountsDue } from './api'
import { IssueAccountModal } from './IssueAccountModal'
import { mayWriteReinsurance } from './model'
import { AccountStateBadge, BalanceText } from './parts'

export function AccountsView() {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const navigate = useNavigate()
  const { actingRole } = useAuth()
  const writer = mayWriteReinsurance(actingRole)
  const { data, isLoading } = useAccounts()
  const { data: due } = useAccountsDue()
  const [treatyId, setTreatyId] = useState<string | null>(null)
  const { query } = usePageSearch('reinsurance')
  const rows = useMemo(
    () =>
      searchRows(data ?? [], query, (r: Account) => [
        r.account_number,
        r.treaty_name,
        r.treaty_number,
        r.currency_code,
        t(`reinsurance.accountStates.${r.state}`),
        ...r.shares.map((s) => s.name),
      ]),
    [data, query, t],
  )
  const open = useMemo(() => openBalances(data ?? []), [data])

  return (
    <div>
      <ViewBar hint={t('reinsurance.accounts.hint')} />
      {(!!due?.length || open.length > 0) && (
        <PanelGrid className="mb-6">
          <Panel title={t('reinsurance.accounts.due')} hint={t('reinsurance.accounts.dueHint')}>
            {!due?.length ? (
              <p className="text-small text-slate-600">{t('reinsurance.accounts.nothingDue')}</p>
            ) : (
              <ul className="flex flex-col divide-y divide-slate-100">
                {due.map((d) => (
                  <li
                    key={d.treaty_id}
                    className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3 first:pt-0 last:pb-0"
                  >
                    <span className="min-w-0">
                      <span className="block font-medium text-slate-800">{d.treaty_name}</span>
                      <span className="block text-caption text-slate-600">
                        {formatPeriod(d.period_from, d.period_to, locale)} ·{' '}
                        {t('reinsurance.accounts.sendBy', { date: formatDate(d.send_by, locale) })}
                      </span>
                    </span>
                    {writer && (
                      <Button variant="secondary" onClick={() => setTreatyId(d.treaty_id)}>
                        <FilePlus2 />
                        {t('reinsurance.actions.prepareAccount')}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title={t('reinsurance.accounts.open')} hint={t('reinsurance.accounts.openHint')}>
            {!open.length ? (
              <p className="text-small text-slate-600">{t('reinsurance.accounts.nothingOpen')}</p>
            ) : (
              <ul className="flex flex-col divide-y divide-slate-100">
                {open.map((o) => (
                  <li
                    key={`${o.entity_id}/${o.currency_code}`}
                    className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3 first:pt-0 last:pb-0"
                  >
                    <span className="flex min-w-0 flex-wrap items-center gap-2 font-medium text-slate-800">
                      {o.name}
                      {o.overdue && (
                        <Badge tone="neg">{t('reinsurance.accountStates.overdue')}</Badge>
                      )}
                    </span>
                    <span className="sm:text-end">
                      <BalanceText value={o.outstanding} currency={o.currency_code} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </PanelGrid>
      )}
      {!isLoading && !rows.length ? (
        <Card className="p-6">
          <EmptyState
            pictogram={query.trim() ? 'search' : undefined}
            title={t(query.trim() ? 'common.noMatches' : 'reinsurance.accounts.empty')}
            hint={t(query.trim() ? 'common.noMatchesHint' : 'reinsurance.accounts.emptyHint')}
          />
        </Card>
      ) : (
        <AccountsTable id="reinsurance-accounts" rows={isLoading ? null : rows} />
      )}
      {treatyId && (
        <IssueAccountModal
          treatyId={treatyId}
          onClose={() => setTreatyId(null)}
          onIssued={(id) => void navigate(`/reinsurance/accounts/${id}`)}
        />
      )}
    </div>
  )
}

const COLUMNS = [COL.code, COL.fill, COL.money, COL.money, COL.date, labelCol('reinsuranceAccount')]

/** One row an account; null while loading. Used by the view and by a treaty. */
export function AccountsTable({ id, rows }: { id: string; rows: readonly Account[] | null }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  return (
    <Table id={id} columns={COLUMNS} yields={[4]} stickyHead freezeFirst>
      <thead>
        <tr>
          <th>{t('reinsurance.columns.account')}</th>
          <th>{t('reinsurance.columns.treaty')}</th>
          <th className="num">{t('reinsurance.columns.balance')}</th>
          <th className="num">{t('reinsurance.columns.outstanding')}</th>
          <th>{t('reinsurance.columns.dueOn')}</th>
          <th>{t('reinsurance.columns.state')}</th>
        </tr>
      </thead>
      <tbody>
        {rows === null ? (
          <SkeletonRows columns={COLUMNS.length} />
        ) : (
          rows.map((r) => (
            <LinkRow
              key={r.id}
              to={`/reinsurance/accounts/${r.id}`}
              className="transition-colors hover:bg-slate-50"
            >
              <td className="font-medium text-slate-800 tabular-nums">{r.account_number}</td>
              <td>
                <Truncate text={r.treaty_name} className="max-w-none text-slate-800" />
                <span className="block text-caption whitespace-normal text-slate-500">
                  {formatPeriod(r.period_from, r.period_to, locale)}
                </span>
              </td>
              <td className="num">
                <BalanceText value={r.balance} currency={r.currency_code} />
              </td>
              <td className="num">
                {r.state === 'cancelled' || r.outstanding === 0 ? (
                  '—'
                ) : (
                  <BalanceText value={r.outstanding} currency={r.currency_code} />
                )}
              </td>
              <td className="text-slate-600">{formatDate(r.due_on, locale)}</td>
              <td>
                <AccountStateBadge state={r.state} />
              </td>
            </LinkRow>
          ))
        )}
      </tbody>
    </Table>
  )
}
