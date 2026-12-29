/** One collection case: how far it is, what was done, the repayment plan and
 * the costs; beside them the debt, the next step and the limitation date. */

import { Pencil, Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router-dom'

import { useAuth } from '../../auth/AuthContext'
import {
  Badge,
  Button,
  COL,
  Callout,
  Card,
  DetailHeader,
  EmptyState,
  Meter,
  SectionTitle,
  Spinner,
  StatusTimeline,
  Table,
  labelCol,
} from '../../components/ui'
import { todayIso } from '../../components/ui/dateEntry'
import { EM_DASH, formatAmount, formatDate } from '../../lib/format'
import { RecoveryModal } from '../claims/ClaimMoneyModals'
import { useClaimPosition } from '../claims/api'
import { useCollectionCosts, useCollectionSteps, useCollections, usePlanPayments } from './api'
import { CloseDialog, ConductDialog, CostDialog, LimitationDialog, PlanDialog, ReasonDialog, StepDialog } from './dialogs'
import { Journal } from './Journal'
import { STAGES, attentionOf, costRows, mayCollect, planRows } from './model'
import type { CollectionCase, CollectionCost } from './model'
import { AttentionBadges, StageBadge } from './parts'

type Open = 'step' | 'conduct' | 'limitation' | 'plan' | 'endPlan' | 'cost' | 'close' | 'reopen' | 'recovery'

export function CollectionPage() {
  const { caseId = '' } = useParams()
  const { t } = useTranslation()
  const { data, isLoading } = useCollections()
  if (isLoading) return <Spinner label={t('common.loading')} />
  const item = data?.find((c) => c.id === caseId)
  if (!item)
    return (
      <Card className="p-6">
        <EmptyState
          pictogram="search"
          title={t('collection.notFound')}
          action={
            <Link to="/claims?view=collection" className="font-medium text-accent-600 hover:underline">
              {t('collection.back')}
            </Link>
          }
        />
      </Card>
    )
  return <CaseFile key={item.id} item={item} />
}

function CaseFile({ item: c }: { item: CollectionCase }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const writer = mayCollect(useAuth().roles)
  const { data: steps } = useCollectionSteps(c.id)
  const { data: costs } = useCollectionCosts(c.id)
  const { data: payments } = usePlanPayments(c.plan_id)
  const { data: position } = useClaimPosition(c.claim_id ?? undefined)
  const [open, setOpen] = useState<Open | null>(null)
  const [reversing, setReversing] = useState<CollectionCost | null>(null)
  const today = todayIso()
  const live = c.closed_at === null
  const edits = writer && live
  const money = (v: number) => `${formatAmount(v, locale, 2)} ${c.currency_code}`
  const close = () => setOpen(null)
  const canRecover = edits && c.claim_id !== null && Number(position?.paid_total ?? 0) > 0 && c.remaining > 0
  const missedLimitation = attentionOf(c, today).includes('limitation')

  return (
    <div>
      <DetailHeader
        eyebrow={`${t('collection.eyebrow')} · ${c.case_number}`}
        title={c.debtor_name}
        status={<StageBadge stage={c.stage} outcome={c.outcome} />}
        meta={[
          c.claim_id && (
            <Link key="c" to={`/claims/${c.claim_id}`} className="text-accent-600 hover:underline">
              {t('collection.claim', { number: c.claim_number })}
            </Link>
          ),
          c.overdue_notification_id && (
            <Link key="n" to={`/overdues/${c.overdue_notification_id}`} className="text-accent-600 hover:underline">
              {t('collection.notification')}
            </Link>
          ),
          <Link key="p" to={`/policies/${c.policy_id}`} className="text-accent-600 hover:underline">
            {c.policy_number}
          </Link>,
          c.policyholder_name,
        ]}
      />
      <Card className="mb-5 px-3 py-4">
        <StatusTimeline
          label={t('collection.columns.stage')}
          steps={STAGES.map((s) => t(`collection.stages.${s}`))}
          current={STAGES.indexOf(c.stage)}
        />
      </Card>
      {c.outcome && c.close_note && (
        <Callout tone={c.outcome === 'paid' ? 'info' : 'warn'} className="mb-5" title={t(`collection.outcomes.${c.outcome}`)}>
          {c.close_note}
        </Callout>
      )}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <aside className="order-1 min-w-0 xl:order-2">
          <Card className="p-5" data-collection-panel>
            <p className="text-caption text-slate-500">{t('collection.columns.remaining')}</p>
            <p className="font-display text-headline leading-tight font-semibold wrap-anywhere text-slate-800 tabular-nums">
              {money(c.remaining)}
            </p>
            <div className="mt-4">
              <Meter
                label={t('collection.panel.collected')}
                value={c.collected}
                cap={c.debt}
                tone="ok"
                figure={t('collection.panel.of', { amount: formatAmount(c.collected, locale), debt: money(c.debt) })}
              />
            </div>
            <dl className="mt-4 flex flex-col divide-y divide-slate-100 border-t border-slate-100 text-small">
              <Fact label={t('collection.columns.next')}>
                {c.next_on || c.next_action
                  ? [c.next_on && formatDate(c.next_on, locale), c.next_action].filter(Boolean).join(' · ')
                  : EM_DASH}
              </Fact>
              <Fact
                label={t('collection.columns.limitation')}
                tone={missedLimitation ? 'text-danger-700' : ''}
                edit={edits ? { label: t('collection.limitation.title'), onClick: () => setOpen('limitation') } : undefined}
              >
                {formatDate(c.limitation_on, locale)}
              </Fact>
              <Fact
                label={t('collection.conduct.label')}
                edit={edits ? { label: t('collection.conduct.title'), onClick: () => setOpen('conduct') } : undefined}
              >
                {c.agent_name ?? t(`collection.conductors.${c.conducted_by}`)}
                {c.agent_terms && <span className="block text-caption font-normal text-slate-500">{c.agent_terms}</span>}
              </Fact>
              {c.court_reference && <Fact label={t('collection.reference')}>{c.court_reference}</Fact>}
              {c.costs > 0 && (
                <Fact label={t('collection.costs.heading')}>
                  {money(c.costs)}
                  {c.costs_open < c.costs && (
                    <span className="block text-caption font-normal text-slate-500">
                      {t('collection.costs.open', { amount: money(c.costs_open) })}
                    </span>
                  )}
                </Fact>
              )}
            </dl>
            <p className="mt-3 flex flex-wrap gap-2 empty:hidden">
              <AttentionBadges item={c} />
            </p>
            {writer && (
              <div className="mt-5 flex flex-col gap-2">
                {live ? (
                  <>
                    <Button onClick={() => setOpen('step')}>{t('collection.step.title')}</Button>
                    {canRecover && (
                      <Button variant="secondary" onClick={() => setOpen('recovery')}>
                        {t('claims.actions.recordRecovery')}
                      </Button>
                    )}
                    <Button variant="ghost" onClick={() => setOpen('close')}>
                      {t('collection.close.title')}
                    </Button>
                  </>
                ) : (
                  <Button variant="secondary" onClick={() => setOpen('reopen')}>
                    {t('collection.reasons.reopen.title')}
                  </Button>
                )}
              </div>
            )}
          </Card>
        </aside>
        <div className="order-2 flex min-w-0 flex-col gap-5 xl:order-1">
          <Card className="p-5">
            <SectionTitle className="mb-3">{t('collection.journal')}</SectionTitle>
            {steps && <Journal steps={steps} currency={c.currency_code} />}
          </Card>

          <Card className="p-5" data-collection-plan>
            <SectionTitle
              className="mb-3"
              hint={
                c.plan_id && c.plan_agreed_on
                  ? t('collection.plan.agreed', { date: formatDate(c.plan_agreed_on, locale) })
                  : undefined
              }
              actions={
                edits && (
                  <>
                    {c.plan_id && (
                      <Button size="sm" variant="ghost" onClick={() => setOpen('endPlan')}>
                        {t('collection.reasons.endPlan.submit')}
                      </Button>
                    )}
                    {c.remaining > 0 && (
                      <Button size="sm" variant="secondary" onClick={() => setOpen('plan')}>
                        {t(c.plan_id ? 'collection.plan.replace' : 'collection.plan.title')}
                      </Button>
                    )}
                  </>
                )
              }
            >
              {t('collection.plan.heading')}
            </SectionTitle>
            {!c.plan_id ? (
              <p className="text-small text-slate-600">{t('collection.plan.none')}</p>
            ) : (
              <Table columns={[COL.fill, COL.money, labelCol('collectionPlan')]}>
                <thead>
                  <tr>
                    <th>{t('collection.plan.day')}</th>
                    <th className="num">{t('collection.step.amount')}</th>
                    <th>{t('collection.plan.state')}</th>
                  </tr>
                </thead>
                <tbody>
                  {planRows(payments ?? [], c.plan_paid ?? 0, today).map((p) => (
                    <tr key={p.sequence}>
                      <td>{formatDate(p.due_on, locale)}</td>
                      <td className="num">{money(p.amount)}</td>
                      <td>
                        <Badge tone={p.state === 'paid' ? 'pos' : p.state === 'missed' ? 'neg' : 'neutral'}>
                          {t(`collection.plan.states.${p.state}`)}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>

          <Card className="p-5" data-collection-costs>
            <SectionTitle
              className="mb-3"
              actions={
                edits && (
                  <Button size="sm" variant="secondary" onClick={() => setOpen('cost')}>
                    <Plus aria-hidden />
                    {t('collection.costs.title')}
                  </Button>
                )
              }
            >
              {t('collection.costs.heading')}
            </SectionTitle>
            {costs?.length ? (
              <ul className="divide-y divide-slate-100">
                {costRows(costs).map((y) => (
                  <li key={y.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 text-small">
                    <span className="min-w-0">
                      <span className="block font-medium text-slate-800">{t(`collection.costKinds.${y.kind}`)}</span>
                      <span className="block text-caption wrap-anywhere text-slate-500">
                        {[formatDate(y.paid_on, locale), y.reference, y.note].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    <span className="flex flex-wrap items-center gap-3">
                      {y.reversal && <Badge tone="warn">{t('parties.reverse.mark')}</Badge>}
                      {y.reversed && <Badge tone="neutral">{t('parties.reverse.reversed')}</Badge>}
                      <span className="font-semibold tabular-nums">
                        {formatAmount(y.reversal ? -y.amount : y.amount, locale, 2)} {y.currency_code}
                      </span>
                      {edits && !y.reversal && !y.reversed && (
                        <Button size="sm" variant="ghost" onClick={() => setReversing(y)}>
                          {t('parties.reverse.open')}
                        </Button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-small text-slate-600">{t('collection.costs.none')}</p>
            )}
          </Card>
        </div>
      </div>

      {open === 'step' && <StepDialog item={c} onClose={close} />}
      {open === 'conduct' && <ConductDialog item={c} onClose={close} />}
      {open === 'limitation' && <LimitationDialog item={c} onClose={close} />}
      {open === 'plan' && <PlanDialog item={c} onClose={close} />}
      {open === 'cost' && <CostDialog item={c} onClose={close} />}
      {open === 'close' && <CloseDialog item={c} onClose={close} />}
      {(open === 'endPlan' || open === 'reopen') && <ReasonDialog target={{ do: open, item: c }} onClose={close} />}
      {reversing && <ReasonDialog target={{ do: 'reverseCost', cost: reversing }} onClose={() => setReversing(null)} />}
      {open === 'recovery' && c.claim_id && (
        <RecoveryModal
          claim={{ id: c.claim_id, currency_code: c.currency_code }}
          paid={Number(position?.paid_total ?? 0)}
          claimable={Number(position?.claimable_amount ?? 0)}
          costsOpen={c.costs_open}
          onClose={close}
        />
      )}
    </div>
  )
}

function Fact({
  label,
  tone = '',
  edit,
  children,
}: {
  label: string
  tone?: string
  edit?: { label: string; onClick: () => void }
  children: React.ReactNode
}) {
  return (
    <div className="flex items-start justify-between gap-3 py-3">
      <div className="min-w-0">
        <dt className="text-caption text-slate-500">{label}</dt>
        <dd className={`font-medium wrap-anywhere ${tone || 'text-slate-800'}`}>{children}</dd>
      </div>
      {edit && (
        <button
          type="button"
          aria-label={edit.label}
          title={edit.label}
          onClick={edit.onClick}
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-accent-500"
        >
          <Pencil className="size-4" aria-hidden />
        </button>
      )}
    </div>
  )
}
