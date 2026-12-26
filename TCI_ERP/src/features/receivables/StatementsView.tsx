/** Reconciliation statements: which are answered, which still wait, and a new
 * one prepared for a policyholder and a currency. */

import { FilePlus2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router-dom'

import { useAuth } from '../../auth/AuthContext'
import { usePageSearch } from '../../components/layout/usePageSearch'
import {
  Button,
  COL,
  Card,
  EmptyState,
  LinkRow,
  SkeletonRows,
  Table,
  Truncate,
  ViewBar,
  labelCol,
} from '../../components/ui'
import { formatDate, formatPeriod } from '../../lib/format'
import { searchRows } from '../../lib/pageSearch'
import { useStatements } from './api'
import { IssueStatementModal } from './IssueStatementModal'
import { mayBill } from './model'
import type { Statement } from './model'
import { BalanceWords, StatementBadge } from './parts'

const COLUMNS = [COL.code, COL.fill, COL.money, COL.date, labelCol('premiumStatement')]

export function StatementsView() {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const navigate = useNavigate()
  const writer = mayBill(useAuth().roles)
  const [params, setParams] = useSearchParams()
  const { data, isLoading } = useStatements()
  const { query } = usePageSearch('premium')
  const [issuing, setIssuing] = useState(false)
  // Opened from a policyholder's debt: only their statements.
  const entity = params.get('entity')
  const rows = useMemo(
    () =>
      searchRows(
        entity ? (data ?? []).filter((s) => s.entity_id === entity) : (data ?? []),
        query,
        (s: Statement) => [
          s.statement_number,
          s.entity_name,
          s.currency_code,
          t(`receivables.statuses.${s.status}`),
        ],
      ),
    [data, entity, query, t],
  )
  const searching = query.trim() !== ''
  return (
    <div>
      <ViewBar
        hint={t('receivables.statements.hint')}
        actions={
          <>
            {entity && (
              <Button
                variant="secondary"
                onClick={() => setParams({ view: 'statements' }, { replace: true })}
              >
                {t('receivables.statements.showAll')}
              </Button>
            )}
            {writer && (
              <Button onClick={() => setIssuing(true)}>
                <FilePlus2 />
                {t('receivables.statements.prepare')}
              </Button>
            )}
          </>
        }
      />
      {!isLoading && !rows.length ? (
        <Card className="p-6">
          <EmptyState
            pictogram={searching ? 'search' : undefined}
            title={t(searching ? 'common.noMatches' : 'receivables.statements.empty')}
            hint={t(searching ? 'common.noMatchesHint' : 'receivables.statements.emptyHint')}
          />
        </Card>
      ) : (
        <Table id="premium-statements" columns={COLUMNS} stickyHead freezeFirst>
          <thead>
            <tr>
              <th>{t('receivables.columns.statement')}</th>
              <th>{t('policies.fields.policyholder')}</th>
              <th className="num">{t('receivables.columns.balance')}</th>
              <th>{t('receivables.columns.issuedOn')}</th>
              <th>{t('premium.fields.status')}</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <SkeletonRows columns={COLUMNS.length} />
            ) : (
              rows.map((s) => (
                <LinkRow
                  key={s.id}
                  to={`/premium/statements/${s.id}`}
                  className="transition-colors hover:bg-slate-50"
                >
                  <td className="font-medium text-slate-800 tabular-nums">{s.statement_number}</td>
                  <td>
                    <Truncate text={s.entity_name} className="max-w-none font-medium text-slate-800" />
                    <span className="block text-caption whitespace-normal text-slate-500">
                      {formatPeriod(s.period_from, s.period_to, locale)}
                    </span>
                  </td>
                  <td className="num">
                    <BalanceWords value={s.closing_balance} currency={s.currency_code} />
                  </td>
                  <td>{formatDate(s.issued_at, locale)}</td>
                  <td>
                    <StatementBadge status={s.status} />
                  </td>
                </LinkRow>
              ))
            )}
          </tbody>
        </Table>
      )}
      {issuing && (
        <IssueStatementModal
          entityId={entity}
          currency={params.get('currency')}
          onClose={() => setIssuing(false)}
          onIssued={(id) => void navigate(`/premium/statements/${id}`)}
        />
      )}
    </div>
  )
}
