/** One claim. The road it is on across the top; on the left the work — the
 * checks and the invoices, the documents, the money, the history; on the right
 * the case panel, the same on every tab: what is payable, why, and the moves
 * open now. */

import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import { useAuth } from '../../auth/AuthContext'
import { Badge, Callout, Card, DetailHeader, EmptyState, Spinner, StatusTimeline, Tabs, WorkStepper } from '../../components/ui'
import type { TabDef } from '../../components/ui'
import { todayIso } from '../../components/ui/dateEntry'
import { GroupChip } from '../groups'
import { ClaimAssessmentTab } from './ClaimAssessmentTab'
import { collectable } from '../collection/model'
import { CollectionCard } from '../collection/parts'
import { ClaimReserveCard } from '../reserves/ClaimReserveCard'
import { ClaimCasePanel } from './ClaimCasePanel'
import { ClaimDocumentsTab } from './ClaimDocumentsTab'
import { ClaimHistoryTab } from './ClaimHistoryTab'
import { ClaimMoneyTab } from './ClaimMoneyTab'
import { useClaim, useClaimCoverage, useClaimReadiness, useClaims, useIndemnity } from './api'
import { CLAIM_TABS, claimChecks, claimStages, claimTab } from './assessment'
import { claimsToWork } from './queueOrder'
import { CLAIM_STATUS_TONE } from './status'
import { hasRole } from '../../lib/roles'

/** The claims this desk is working, oldest first, around the open one. */
function ClaimsStepper({ current }: { current: string }) {
  const { t } = useTranslation()
  const { data } = useClaims()
  return (
    <WorkStepper
      current={current}
      label={t('claims.stepper')}
      items={data && claimsToWork(data).map((c) => ({ id: c.id, to: `/claims/${c.id}`, name: c.buyer_name }))}
    />
  )
}

export function ClaimDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { t } = useTranslation()
  const { roles } = useAuth()
  const [params, setParams] = useSearchParams()
  const { data: claim, isLoading } = useClaim(id)
  const { data: readiness } = useClaimReadiness(id)
  const { data: coverage, isLoading: loadingLines } = useClaimCoverage(id)
  const { data: live } = useIndemnity(id)

  if (isLoading || loadingLines) return <Spinner label={t('common.loading')} />
  if (!claim) return <EmptyState title={t('claims.notFound')} />

  const active = claimTab(params.get('tab'))
  const tabs: TabDef[] = CLAIM_TABS.map((key) => ({ key, label: t(`claims.tabs.${key}`) }))
  const lines = coverage ?? []
  const missing = readiness?.missing ?? []
  const checks = claimChecks({
    claim,
    lines,
    missing: readiness ? missing : null,
    trace: claim.indemnity_trace ?? live ?? null,
    today: todayIso(),
  })
  const stages = claimStages(claim)
  const blockers = readiness?.blockers ?? []

  return (
    <div>
      {hasRole(roles, 'claims') && <ClaimsStepper current={claim.id} />}
      <DetailHeader
        eyebrow={`${t('claims.eyebrow')} · ${claim.claim_number}`}
        title={claim.buyer_name}
        status={<Badge tone={CLAIM_STATUS_TONE[claim.status]}>{t(`claims.statuses.${claim.status}`)}</Badge>}
        meta={[
          <Link key="p" to={`/policies/${claim.policy_id}`} className="text-accent-600 hover:underline">
            {claim.policy_number}
          </Link>,
          <Link key="h" to={`/entities/${claim.policyholder_entity_id}`} className="text-accent-600 hover:underline">
            {claim.policyholder_name}
          </Link>,
          claim.assessment_age_days !== null && (
            <span key="a" title={t('claims.ageHint')}>
              {t('claims.fields.ageColumn')}{' '}
              {t('policies.terms.days', { count: Math.round(Number(claim.assessment_age_days)) })}
            </span>
          ),
          // An open claim on a sister company is exactly the thing a group
          // view exists to surface, so the group is named where it is judged.
          <GroupChip key="g" compact entityId={claim.buyer_entity_id} />,
        ]}
      />

      <Card className="mb-5 px-3 py-4">
        <StatusTimeline
          label={t('claims.stages.label')}
          steps={stages.steps.map((s) => t(`claims.stages.${s}`))}
          current={stages.current}
          attention={stages.attention}
        />
      </Card>

      {claim.status === 'draft' && blockers.length > 0 && (
        <Callout tone="warn" title={t('claims.blockersTitle')} className="mb-5">
          <ul className="list-disc space-y-0.5 pl-5">
            {blockers.map((b) => (
              <li key={b}>{t(b)}</li>
            ))}
          </ul>
        </Callout>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        {/* On a phone the figure and the next step come first. */}
        <aside className="order-1 min-w-0 xl:sticky xl:top-20 xl:order-3 xl:max-h-[calc(100vh-6rem)] xl:overflow-y-auto space-y-5">
          <ClaimCasePanel
            claim={claim}
            roles={roles}
            live={live ?? null}
            lines={lines}
            checks={checks}
            missing={missing}
          />
          <ClaimReserveCard claim={claim} />
          <CollectionCard
            target={{ claimId: claim.id, debtorId: claim.buyer_entity_id, debtorName: claim.buyer_name }}
            mayOpen={collectable(claim.status)}
          />
        </aside>
        <div className="order-2 min-w-0 xl:order-1 xl:col-span-2">
          <Tabs tabs={tabs} active={active} onChange={(key) => setParams({ tab: key })} />
        </div>
        <div className="order-3 min-w-0 xl:order-2">
          {active === 'assessment' && <ClaimAssessmentTab claim={claim} lines={lines} checks={checks} />}
          {active === 'documents' && <ClaimDocumentsTab claim={claim} />}
          {active === 'money' && <ClaimMoneyTab claim={claim} />}
          {active === 'history' && <ClaimHistoryTab claimId={claim.id} />}
        </div>
      </div>
    </div>
  )
}
