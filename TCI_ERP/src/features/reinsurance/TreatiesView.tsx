/** The treaties, active ones first: one row each, opened by a press. */

import { Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'

import { useAuth } from '../../auth/AuthContext'
import { usePageSearch } from '../../components/layout/usePageSearch'
import {
  Button,
  COL,
  EmptyState,
  LinkRow,
  SkeletonRows,
  Table,
  Truncate,
  ViewBar,
  labelCol,
} from '../../components/ui'
import { EM_DASH, formatCompact, formatPeriod } from '../../lib/format'
import { searchRows } from '../../lib/pageSearch'
import { useTreaties } from './api'
import { mayWriteReinsurance, sortTreaties } from './model'
import type { Treaty } from './model'
import { TreatyStateBadge } from './parts'
import { useTermsLine } from './useTermsLine'
import { TreatyForm } from './TreatyForm'

const COLUMNS = [COL.fill, COL.fill, COL.moneyShort, COL.moneyShort, labelCol('treatyState')]

export function TreatiesView() {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const { actingRole } = useAuth()
  const navigate = useNavigate()
  const termsLine = useTermsLine()
  const { data, isLoading } = useTreaties()
  const [creating, setCreating] = useState(false)
  const { query } = usePageSearch('reinsurance')
  const writer = mayWriteReinsurance(actingRole)

  const rows = useMemo(
    () =>
      searchRows(sortTreaties(data ?? []), query, (r: Treaty) => [
        r.name,
        r.treaty_number,
        r.reference ?? '',
        t(`reinsurance.kinds.${r.kind}`),
        t(`reinsurance.states.${r.state}`),
        ...r.participants.map((p) => p.name),
      ]),
    [data, query, t],
  )
  const panel = (r: Treaty) => {
    const lead = r.participants.find((p) => p.is_lead)?.name ?? r.participants[0]?.name
    if (!lead) return t('reinsurance.gaps.panel')
    const others = r.participants.length - 1
    return others ? t('reinsurance.treaties.panel', { lead, others }) : lead
  }
  const uzs = (v: number | null) => (v === null ? EM_DASH : `${formatCompact(v, locale)} UZS`)
  const add = (
    <Button onClick={() => setCreating(true)}>
      <Plus />
      {t('reinsurance.actions.new')}
    </Button>
  )

  return (
    <div>
      <ViewBar hint={t('reinsurance.treaties.hint')} actions={writer ? add : undefined} />
      {!isLoading && !data?.length ? (
        <EmptyState
          title={t('reinsurance.treaties.empty')}
          hint={t('reinsurance.treaties.emptyHint')}
          action={writer ? add : undefined}
        />
      ) : !isLoading && !rows.length ? (
        <EmptyState
          pictogram="search"
          title={t('common.noMatches')}
          hint={t('common.noMatchesHint')}
        />
      ) : (
        <Table id="reinsurance-treaties" columns={COLUMNS} yields={[3, 2]} stickyHead freezeFirst>
          <thead>
            <tr>
              <th>{t('reinsurance.columns.treaty')}</th>
              <th>{t('reinsurance.columns.terms')}</th>
              <th className="num">{t('reinsurance.columns.cededPremium')}</th>
              <th className="num">{t('reinsurance.columns.cededLosses')}</th>
              <th>{t('reinsurance.columns.state')}</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <SkeletonRows columns={COLUMNS.length} />
            ) : (
              rows.map((r) => (
                <LinkRow
                  key={r.id}
                  to={`/reinsurance/${r.id}`}
                  className="transition-colors hover:bg-slate-50"
                >
                  <td>
                    <Truncate text={r.name} className="max-w-none font-medium text-slate-800" />
                    <span className="block text-caption whitespace-normal text-slate-500">
                      {t(`reinsurance.kinds.${r.kind}`)} ·{' '}
                      {formatPeriod(r.period_from, r.period_to, locale)}
                    </span>
                  </td>
                  <td className="text-slate-700">
                    <span className="whitespace-normal">{termsLine(r)}</span>
                    <span className="block truncate text-caption text-slate-500">{panel(r)}</span>
                  </td>
                  <td className="num">{uzs(r.ceded_premium_uzs)}</td>
                  <td className="num">
                    {r.status === 'draft' ? EM_DASH : uzs(r.ceded_losses_uzs)}
                  </td>
                  <td>
                    <TreatyStateBadge state={r.state} />
                  </td>
                </LinkRow>
              ))
            )}
          </tbody>
        </Table>
      )}
      {creating && (
        <TreatyForm
          treaty={null}
          onClose={() => setCreating(false)}
          onSaved={(id) => void navigate(`/reinsurance/${id}`)}
        />
      )}
    </div>
  )
}
