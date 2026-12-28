/** Buyer "Limits" tab: this buyer's limit on every policy, one row each, which
 * the credit underwriter changes from the row (0134); and the full supersede
 * chain per policy under «История» (immutable decision history). */

import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import { useAuth } from '../../auth/AuthContext'
import { Badge, Button, Card, COL, EmptyState, labelCol, LinkRow, Segmented, Spinner, Table, Truncate } from '../../components/ui'
import { EM_DASH, formatAmount, formatDate } from '../../lib/format'
import { useBuyerDebts } from '../debt/api'
import { useBuyerDecisions, useBuyerExposure, useLimitRequests } from './api'
import { DecisionMark } from './DecisionMark'
import { buildLimitChains } from './exposure'
import { maySetLimit, outcomeTone, statusTone } from './machine'
import { OPEN_REQUEST } from './setLimit'
import { SetLimitStudio } from './SetLimitStudio'
import type { CreditLimitDecision } from './types'

export function BuyerLimitsTab({ entityId }: { entityId: string }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'

  const decisions = useBuyerDecisions(entityId)
  const exposure = useBuyerExposure(entityId)
  const { data: debts } = useBuyerDebts(entityId)
  const { roles } = useAuth()
  const requests = useLimitRequests()
  const [setting, setSetting] = useState<{ policyId?: string } | null>(null)
  const [mode, setMode] = useState<'effective' | 'history'>('effective')

  // The scope's label, from the decisions' own join: a policy number, or the
  // submission a pre-bind limit belongs to. Never the bare id.
  const scopeLabel = useMemo(() => {
    const map = new Map<string, { title: string; holder: string | null; policy: boolean }>()
    for (const d of decisions.data ?? []) {
      const r = d.credit_limit_requests
      const key = r.policy_id ?? 'pre-bind'
      if (map.has(key)) continue
      map.set(key, {
        title: r.policies?.policy_number ?? r.insurance_requests?.request_number ?? t('limits.preBindScope'),
        holder: r.policies?.legal_entities?.name ?? null,
        policy: Boolean(r.policy_id),
      })
    }
    return (id: string) => map.get(id) ?? null
  }, [decisions.data, t])

  const chains = useMemo(
    () =>
      buildLimitChains(
        (decisions.data ?? []).map((d) => ({
          ...d,
          policy_id: d.credit_limit_requests.policy_id ?? 'pre-bind',
        })),
      ),
    [decisions.data],
  )

  if (decisions.isLoading) return <Spinner label={t('common.loading')} />
  const may = maySetLimit(roles)
  const studio = setting && (
    <SetLimitStudio entityId={entityId} policyId={setting.policyId} onClose={() => setSetting(null)} onDone={() => setSetting(null)} />
  )
  // Open requests are work on this buyer too: shown even with no limit yet.
  const open = (requests.data ?? []).filter((r) => r.entity_id === entityId && OPEN_REQUEST.includes(r.status))
  if (!chains.length && !open.length) {
    return (
      <>
        <EmptyState
          title={t('limits.noneForBuyer')}
          hint={t(may ? 'limits.set.emptyHint' : 'limits.noneForBuyerHint')}
          action={may && <Button onClick={() => setSetting({})}>{t('entities.actions.setLimit')}</Button>}
        />
        {studio}
      </>
    )
  }

  const isCurrent = (d: CreditLimitDecision): boolean =>
    d.lifecycle === 'effective' && (d.valid_until === null || d.valid_until >= todayIso())

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          value={mode}
          options={[
            { key: 'effective', label: t('limits.modeEffective') },
            { key: 'history', label: t('limits.modeHistory') },
          ]}
          onChange={(key) => setMode(key as 'effective' | 'history')}
        />
        {exposure.data?.exposure_uzs != null && (
          <span className="text-small text-slate-500">
            {t('limits.exposureTotal')}:{' '}
            <span className="num font-semibold text-slate-800">
              {formatAmount(Number(exposure.data.exposure_uzs), locale, 0)} UZS
            </span>
            {exposure.data.missing_rates > 0 && (
              <span className="ml-1 text-warn-500">
                ({t('limits.missingRates', { count: exposure.data.missing_rates })})
              </span>
            )}
          </span>
        )}
      </div>

      {mode === 'effective' && (
        <Table columns={[COL.fill, COL.moneyShort, COL.review, labelCol('limitStatus')]}>
          <thead>
            <tr>
              <th>{t('limits.fields.policyAndPolicyholder')}</th>
              <th className="num">{t('limits.bar.current')}</th>
              <th>{t('limits.fields.validUntil')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {[
              ...chains.map((c) => {
                const now = c.decisions.find(isCurrent) ?? null
                return { key: c.policyId, scope: scopeLabel(c.policyId), policy: scopeLabel(c.policyId)?.policy === true, now, request: open.find((r) => r.policy_id === c.policyId) ?? null }
              }),
              ...open
                .filter((r) => !chains.some((c) => c.policyId === (r.policy_id ?? 'pre-bind')))
                .map((r) => ({
                  key: r.id,
                  scope: {
                    title: r.policies?.policy_number ?? r.insurance_requests?.request_number ?? t('limits.preBindScope'),
                    holder: r.policies?.legal_entities?.name ?? r.insurance_requests?.legal_entities?.name ?? null,
                  },
                  policy: false,
                  now: null,
                  request: r,
                })),
            ].map((row) => {
              const owed = debts?.find((d) => d.policy_id === row.key && d.outstanding !== null)
              const covers = row.now !== null && row.now.approved_amount !== null && Number(row.now.approved_amount) > 0
              return (
                <LinkRow key={row.key} to={`/limits/${row.request?.id ?? row.now?.request_id ?? chains.find((c) => c.policyId === row.key)?.decisions[0].request_id}`}>
                  <td>
                    <Truncate text={row.scope?.holder ?? row.scope?.title ?? ''} className="max-w-none font-medium text-slate-800">
                      {row.scope?.holder ?? row.scope?.title}
                    </Truncate>
                    {row.scope?.holder && <span className="block text-caption text-slate-600">{row.scope.title}</span>}
                  </td>
                  <td className="num font-semibold">
                    {covers ? `${formatAmount(Number(row.now?.approved_amount), locale, 0)} ${row.now?.currency_code}` : EM_DASH}
                    {owed && (
                      <span className={`block text-caption font-normal ${(owed.over_limit ?? 0) > 0 ? 'text-danger-700' : 'text-slate-500'}`}>
                        {t('limits.set.owes', { amount: `${formatAmount(owed.outstanding, locale, 0)} ${owed.currency_code}` })}
                      </span>
                    )}
                  </td>
                  <td className="text-slate-600">
                    {row.now === null ? (
                      EM_DASH
                    ) : covers ? (
                      row.now.valid_until ? (
                        formatDate(row.now.valid_until, locale)
                      ) : (
                        t('limits.untilReview')
                      )
                    ) : (
                      <Badge tone={outcomeTone(row.now.outcome)}>{t(`limits.outcomes.${row.now.outcome}`)}</Badge>
                    )}
                  </td>
                  {/* An open request is worked on where it is; otherwise the limit is changed from here. */}
                  <td className="text-right">
                    {row.request ? (
                      <Badge tone={statusTone(row.request.status)}>{t(`limits.statuses.${row.request.status}`)}</Badge>
                    ) : (
                      may &&
                      row.policy && (
                        <Button size="sm" variant="secondary" onClick={() => setSetting({ policyId: row.key })}>
                          {t('limits.set.change')}
                        </Button>
                      )
                    )}
                  </td>
                </LinkRow>
              )
            })}
          </tbody>
        </Table>
      )}

      {mode === 'history' && chains.map((chain) => {
        const scope = scopeLabel(chain.policyId)
        return (
          <Card key={chain.policyId} className="p-5">
            <h3 className="mb-2 text-body font-semibold text-slate-800">
              {scope?.policy ? (
                <Link to={`/policies/${chain.policyId}`} className="text-accent-700 hover:underline">
                  {scope.title}
                </Link>
              ) : (
                <span>{scope?.title ?? t('limits.preBindScope')}</span>
              )}
              {scope?.holder && <span className="ml-2 font-normal text-slate-500">{scope.holder}</span>}
            </h3>
            <ol className="flex flex-col gap-2">
              {chain.decisions.map((d) => (
                <li
                  key={d.id}
                  className={`flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-md border px-3 py-2 text-small ${
                    isCurrent(d) ? 'border-slate-200 bg-white' : 'border-slate-100 bg-slate-50 opacity-80'
                  }`}
                >
                  <Badge tone={outcomeTone(d.outcome)}>{t(`limits.outcomes.${d.outcome}`)}</Badge>
                  <span className="num font-semibold">
                    {d.approved_amount !== null
                      ? `${formatAmount(Number(d.approved_amount), locale)} ${d.currency_code}`
                      : EM_DASH}
                  </span>
                  <span className="text-slate-500">
                    {formatDate(d.valid_from, locale)} — {d.valid_until ? formatDate(d.valid_until, locale) : t('limits.untilReview')}
                  </span>
                  <Badge tone={d.lifecycle === 'effective' ? 'pos' : 'neutral'}>{t(`limits.lifecycles.${d.lifecycle}`)}</Badge>
                  <DecisionMark reasonKey={d.system_reason_key} />
                  {d.credit_limit_requests.own_initiative && <Badge>{t('limits.set.ownInitiative')}</Badge>}
                  <span className="ml-auto text-caption text-slate-500">
                    {formatDate(d.decided_at, locale)}
                  </span>
                  {d.comment && <p className="w-full text-slate-500">{d.comment}</p>}
                </li>
              ))}
            </ol>
          </Card>
        )
      })}
      {studio}
    </div>
  )
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10)
}
