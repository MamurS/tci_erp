/**
 * Limit request page: request card + status timeline, buyer snapshot
 * (grade, calculated limit, current effective limit), and the decision
 * form with the authority preflight banner (same conversion rule as the
 * SQL function — authority.ts is the contract mirror).
 *
 * Since 0060 a decision beyond the decider's authority is not recorded: it
 * is sent to a named validator («Отправить на валидацию»), and while a step
 * is pending the page says with whom, the validator gets their panel here
 * (?focus=validation), and the chain is listed under «Валидация».
 */

import { useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Plus, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import {
  AmountInput,
  Badge,
  Button,
  Card,
  DateInput,
  EmptyState,
  ErrorBoundary,
  Field,
  GradeScale,
  gradeSolid,
  HeroBand,
  HumanAmount,
  Input,
  KpiCard,
  LinkButton,
  Meter,
  meterState,
  Modal,
  Select,
  Spinner,
  SectionTitle,
  Textarea,
} from '../../components/ui'
import { useLatestGrades } from '../entities/api'
import { amountToPlain, parseAmount } from '../../components/ui/amount'
import { useAuth } from '../../auth/AuthContext'
import { bandForGrade, hasRole } from '../../lib/roles'
import { EM_DASH, formatAmount, formatDate, formatMoment } from '../../lib/format'
import { useGradeScale } from '../../lib/gradeScale'
import { pickParam } from '../../lib/deepLink'
import { refusalOr } from '../../lib/optimistic'
import { DEEP_LINK_SCROLL_MARGIN, useDeepLinkFocus } from '../../lib/useDeepLinkFocus'
import { useAssessments } from '../entities/rating/assessmentsApi'
import {
  useDecideLimitRequest,
  useEffectiveLimits,
  useLatestRatesFor,
  useLimitRequest,
  useMyAuthorityUzs,
  useSalesWindowHours,
  useStartLimitReview,
  useSubmitLimitRequest,
  useWithdrawLimitRequest,
} from './api'
import { preflight } from './authority'
import type { AuthorityPreflight } from './authority'
import { BuyerDossier } from './BuyerDossier'
import { DecisionBar } from './DecisionBar'
import { GroupChip, GroupPreflightNotice, preflightState, useGroupPreflight } from '../groups'
import type { GroupPreflight } from '../groups'
import { useSystemDecisionMarks } from './adtApi'
import { AutoDecisionPanel } from './AutoDecisionPanel'
import { CommercialStageSection } from './CommercialStageSection'
import { InformationSection } from './InformationSection'
import { mayWaiveInformation } from './information'
import { DecisionMark } from './DecisionMark'
import { ReleaseBadge } from './ReleaseBadge'
import { useSuggestedInCurrency } from './useSuggestedInCurrency'
import { SendForValidationModal } from './ValidationDialogs'
import {
  CommitteePanel,
  ValidationHistory,
  ValidationPanel,
  ValidationStatusLine,
} from './ValidationSection'
import { NoticeReceipts } from '../notices/NoticeReceipts'
import { RequestChangesSection } from './RequestChangesSection'
import { BuyerRiskFacts, BuyerRiskNotices } from '../risk/integrationDecision'
import { useDecisionRisk } from '../risk/integrationHooks'
import { outcomeBlocked, rankShort } from '../risk/integration'
import { myPendingStep, validationKind } from './validation'
import type { NeedsValidation } from './validation'
import {
  useStepLevels,
  useStepState,
  useSubmitLimitForValidation,
  useValidationHistory,
  useValidationLevels,
  useValidationState,
} from './validationApi'
import {
  canDecideAs,
  canStartReview,
  canSubmit,
  canWithdraw,
  isOpen,
  outcomeTone,
  statusTone,
  requestAgeDays,
} from './machine'
import type { ConditionInput, LimitRequestWithRefs } from './types'
import { todayIso } from '../../components/ui/dateEntry'
import { deadlineOn } from './deadline'
import { fourEyesNoticeKey, fourEyesRefusal } from './fourEyes'
import { CONDITION_TYPES, requestScopeFilter } from './types'
import { SanctionsMark } from '../sanctions/components'

/** The sections `?focus=` may name; each is the `id` of its card. */
const LIMIT_FOCUS_TARGETS = ['decision', 'commercial', 'validation'] as const

/** The request's figures on the band: what is asked, on what terms, the
 * buyer's grade in its own colour, and how long it has waited. */
function RequestHeroFigures({
  request,
  locale,
}: {
  request: LimitRequestWithRefs
  locale: string
}) {
  const { t } = useTranslation()
  const grades = useLatestGrades()
  const grade = grades.data?.get(request.entity_id)
  const age = requestAgeDays(request.submitted_at, new Date().toISOString())
  // Once decided or withdrawn there is no deadline left to keep (0105).
  const due = isOpen(request.status) ? deadlineOn(request.decision_due_on, todayIso()) : null
  return (
    <>
      <KpiCard
        tone="inverse"
        label={t('limits.hero.requested')}
        title={`${formatAmount(Number(request.requested_amount), locale, 2)} ${request.currency_code}`}
        value={<HumanAmount value={Number(request.requested_amount)} decimals={1} />}
        unit={request.currency_code}
        meta={
          request.requested_payment_terms_days !== null
            ? t('limits.hero.terms', { days: request.requested_payment_terms_days })
            : t('limits.hero.noTerms')
        }
      />
      <KpiCard
        tone="inverse"
        ribbon={grade ? gradeSolid(grade) : undefined}
        label={t('limits.hero.grade')}
        value={grade ?? EM_DASH}
        meta={t('limits.hero.band', { band: t(`limits.bands.${bandForGrade(grade)}`) })}
      />
      <KpiCard
        tone="inverse"
        label={t(due ? 'limits.deadline.decideBy' : 'limits.hero.waiting')}
        value={due ? formatDate(request.decision_due_on, locale) : age === null ? EM_DASH : formatAmount(age, locale, 0)}
        unit={due || age === null ? undefined : t('limits.hero.days', { count: age })}
        meta={
          due?.state === 'overdue' ? (
            <span className="font-semibold text-danger-200">{t('limits.deadline.late', { count: due.days })}</span>
          ) : due?.state === 'today' ? (
            <span className="font-semibold">{t('limits.deadline.today')}</span>
          ) : request.submitted_at ? (
            t('limits.hero.since', { date: formatDate(request.submitted_at, locale) })
          ) : (
            t('limits.hero.notSubmitted')
          )
        }
      />
    </>
  )
}

export function LimitRequestPage() {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const { id = '' } = useParams()
  const { session, roles } = useAuth()

  const { data: request, isLoading } = useLimitRequest(id)
  const submit = useSubmitLimitRequest()
  const startReview = useStartLimitReview()
  const withdraw = useWithdrawLimitRequest()
  const [withdrawOpen, setWithdrawOpen] = useState(false)
  const [withdrawComment, setWithdrawComment] = useState('')
  const [actionError, setActionError] = useState<string | null>(null)
  // What a validation step became, said here: the form or panel that did it
  // goes away with the answer.
  const [notice, setNotice] = useState<string | null>(null)

  // On validation (0060, 0071): with which level or whom (any colleague), and
  // the chain itself (admin and the people of the chain and its levels).
  const validationState = useValidationState(id ? [id] : [])
  const validationLevels = useValidationLevels(id ? [id] : [])
  const history = useValidationHistory(id)
  const stepLevels = useStepLevels(id)
  const pendingValidation = validationState.data?.[0] ?? null
  const pendingLevel = validationLevels.data?.[0] ?? null
  // The caller's own view of the pending step: may they answer it, and the
  // committee's tally. Nothing for anyone outside the chain and its levels.
  const stepState = useStepState(pendingValidation?.validation_id ?? null)
  const pendingStep =
    (history.data ?? []).find((s) => s.id === pendingValidation?.validation_id) ?? null
  const myStep =
    myPendingStep(history.data ?? [], session?.user.id) ??
    (stepState.data?.can_answer && !stepState.data.is_committee ? pendingStep : null)
  const committeeStep =
    stepState.data?.is_committee && stepState.data.status === 'pending' ? pendingStep : null

  // ?focus=decision|commercial|validation — the Agenda's «decide» / «adjust»
  // / «validate» link lands on the section where that is done. A section this
  // person does not get (no rights, wrong status) is simply never found, and
  // the page is as usual.
  const [searchParams] = useSearchParams()
  const focus = pickParam(searchParams.get('focus'), LIMIT_FOCUS_TARGETS)
  useDeepLinkFocus(focus, { focusField: focus === 'decision', ready: !history.isLoading })

  if (isLoading) return <Spinner label={t('common.loading')} />
  if (!request) {
    return (
      <EmptyState
        title={t('limits.notFound')}
        action={
          <LinkButton to="/limits" variant="secondary">
            {t('limits.backToQueue')}
          </LinkButton>
        }
      />
    )
  }

  const isRequester = request.requested_by === session?.user.id
  // A request on validation is decided only by its validator, from the panel
  // (decide_limit_request refuses everyone else); the form waits until the
  // page knows, so it never shows for a moment and goes.
  const validationKnown = !validationState.isLoading
  const onValidation = pendingValidation !== null
  // Four eyes (0063): whoever raised the request never reviews or decides it.
  const ownRefusal = fourEyesRefusal({
    userId: session?.user.id,
    requestedBy: request.requested_by,
    stream: 'credit',
  })
  const mayDecideByRole = validationKnown && !onValidation && canDecideAs(request.status, roles)
  const showDecisionForm = mayDecideByRole && ownRefusal === null
  // Escalated with no named validator: the group control (0040), or an
  // escalation from before 0060.
  const awaitingSenior =
    validationKnown &&
    !onValidation &&
    request.status === 'escalated' &&
    !hasRole(roles, 'credit_underwriter')

  const act = async (action: Promise<unknown>) => {
    setActionError(null)
    try {
      await action
    } catch (failure) {
      // The optimistic status is already rolled back; say why, mapped.
      setActionError(t(refusalOr(failure, 'common.saveFailed')))
    }
  }

  return (
    <div>
      <HeroBand
        eyebrow={t('limits.hero.eyebrow')}
        title={
          <Link to={`/entities/${request.entity_id}`} className="hover:underline">
            {request.legal_entities?.name ?? EM_DASH}
          </Link>
        }
        status={
          onValidation ? (
            <Badge tone="warn" size="md">
              {t('limits.validation.badge')}
            </Badge>
          ) : (
            <Badge tone={statusTone(request.status)} size="md">
              {t(`limits.statuses.${request.status}`)}
            </Badge>
          )
        }
        subtitle={
          <span>
            <Link to="/limits" className="text-sky-200 hover:text-white hover:underline">
              {t('nav.limits')}
            </Link>
            {/* A pre-bind request has no policy yet: the submission is where
                it lives, so the trail never links to /policies/null. */}
            {request.policy_id && (
              <>
                {' / '}
                <Link
                  to={`/policies/${request.policy_id}`}
                  className="text-sky-200 hover:text-white hover:underline"
                >
                  {request.policies?.policy_number ?? EM_DASH}
                </Link>
              </>
            )}
            {request.insurance_request_id && (
              <>
                {' / '}
                <Link
                  to={`/requests/${request.insurance_request_id}`}
                  className="text-sky-200 hover:text-white hover:underline"
                >
                  {request.insurance_requests?.request_number ?? t('limits.fromSubmission')}
                </Link>
              </>
            )}
          </span>
        }
        actions={
          <div className="flex items-center gap-2">
            {canSubmit(request.status) && (
              <Button
                onClick={() => void act(submit.mutateAsync(request.id))}
                loading={submit.isPending}
              >
                {t('limits.actions.submit')}
              </Button>
            )}
            {canStartReview(request.status) && showDecisionForm && (
              <Button
                variant="secondary"
                onClick={() => void act(startReview.mutateAsync(request.id))}
                loading={startReview.isPending}
              >
                {t('limits.actions.startReview')}
              </Button>
            )}
            {/* Destructive, so it looks it — and it names its object: «Отозвать»
                alone could be read as revoking the buyer's limit. */}
            {canWithdraw(request.status, roles, isRequester) && (
              <Button variant="dangerOutline" onClick={() => setWithdrawOpen(true)}>
                {t('limits.actions.withdrawRequest')}
              </Button>
            )}
          </div>
        }
      >
        <RequestHeroFigures request={request} locale={locale} />
      </HeroBand>

      {actionError && (
        <div
          className="mb-4 rounded-md border border-neg-500/30 bg-neg-50 px-4 py-3 text-small text-neg-500"
          role="alert"
        >
          {actionError}
        </div>
      )}
      {notice && (
        <div
          className="mb-4 rounded-md border border-pos-500/25 bg-pos-50 px-4 py-3 text-small text-slate-800"
          role="status"
        >
          {notice}
        </div>
      )}

      {/* One decision column (Prompt 30): the work — the decision, or the
          validation step, or what is still missing — comes first and alone;
          the facts it rests on sit beside it as context. */}
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex flex-col gap-5">
          {/* Waiting for the buyer's data, not for a decision (0067). */}
          {request.status === 'information_gathering' && (
            <InformationSection
              requestId={request.id}
              entityId={request.entity_id}
              mayWaive={mayWaiveInformation(roles, isRequester)}
              onNotice={setNotice}
            />
          )}
          {pendingValidation && (
            <ValidationStatusLine state={pendingValidation} level={pendingLevel} />
          )}
          {myStep && (
            <div id="validation" className={`rounded-lg ${DEEP_LINK_SCROLL_MARGIN}`}>
              <ValidationPanel
                request={request}
                step={myStep}
                level={(stepLevels.data ?? []).find((l) => l.validation_id === myStep.id) ?? null}
                onResolved={setNotice}
              />
            </div>
          )}
          {committeeStep && stepState.data && (
            <div id="validation" className={`rounded-lg ${DEEP_LINK_SCROLL_MARGIN}`}>
              <CommitteePanel
                request={request}
                step={committeeStep}
                state={stepState.data}
                onResolved={setNotice}
              />
            </div>
          )}
          {mayDecideByRole && ownRefusal !== null && (
            <Card
              className="border-warn-500/30 bg-warn-50 p-5 text-body text-slate-800"
              role="note"
            >
              {t(fourEyesNoticeKey(ownRefusal, 'credit'))}
            </Card>
          )}
          {awaitingSenior && (
            <Card className="border-warn-500/30 bg-warn-50 p-5 text-body text-warn-500">
              {t('limits.awaitingSenior')}
            </Card>
          )}
          {/* Prompt 31: no cover for a sanctioned party (red), and the sector
              and country warnings (amber) — the cover matrix's rank warning
              only to the credit decider, whose rank it is. */}
          <BuyerRiskNotices
            entityId={request.entity_id}
            showRank={showDecisionForm}
            showWarnings={isOpen(request.status)}
          />
          {/* The wrappers carry the ?focus= targets. Neither has a look of its
              own; `empty:hidden` keeps the commercial one out of the column's
              gap while the section renders itself away. */}
          {showDecisionForm ? (
            <div id="decision" data-tour="limit-decision" className={`rounded-lg ${DEEP_LINK_SCROLL_MARGIN}`}>
              <DecisionForm request={request} onNotice={setNotice} />
            </div>
          ) : (
            <OutcomeCard request={request} />
          )}
          {/* Stage 2: commercial adjustment + the release state of the
              effective decision. Renders itself away when there is none. */}
          <div id="commercial" className={`rounded-lg empty:hidden ${DEEP_LINK_SCROLL_MARGIN}`}>
            <CommercialStageSection
              request={request}
              validation={pendingValidation}
              onNotice={setNotice}
            />
          </div>
          {/* The request itself, full width of the decision column: below the
              work, never squeezed beside it (owner, 2026-10-27). */}
          <RequestCard request={request} locale={locale} />
        </div>
        <div className="flex flex-col gap-5">
          <ErrorBoundary resetKey={request.id}>
            <BuyerSnapshot request={request} locale={locale} />
          </ErrorBoundary>
          {/* What we already know of the debtor, so the decision is made
              here and not across five sections. */}
          <ErrorBoundary resetKey={request.id}>
            <BuyerDossier request={request} />
          </ErrorBoundary>
          {/* What the policyholder changed (0075). */}
          <RequestChangesSection requestId={request.id} />
          {/* Whether the policyholder knows (0100). */}
          <NoticeReceipts requestId={request.id} />
          {/* The auto-decision rule's answer (0061): the credit desk only. */}
          <AutoDecisionPanel requestId={request.id} />
        </div>
      </div>

      {/* Full width: who decided, who validated, what changed. Drawn only
          for admin and the people of a chain (the function's own rule). */}
      {(history.data?.length ?? 0) > 0 && (
        <div className="mt-5">
          <ValidationHistory
            steps={history.data ?? []}
            levels={stepLevels.data ?? []}
            locale={locale}
          />
        </div>
      )}

      {withdrawOpen && (
        <Modal
          open
          onClose={() => setWithdrawOpen(false)}
          title={t('limits.withdrawTitle')}
          footer={
            <>
              <Button variant="secondary" onClick={() => setWithdrawOpen(false)}>
                {t('common.cancel')}
              </Button>
              <Button
                variant="danger"
                loading={withdraw.isPending}
                onClick={() =>
                  void act(
                    withdraw
                      .mutateAsync({ requestId: request.id, comment: withdrawComment })
                      .then(() => setWithdrawOpen(false)),
                  )
                }
              >
                {t('limits.actions.withdrawRequest')}
              </Button>
            </>
          }
        >
          <p className="mb-3 text-body text-slate-600">{t('limits.withdrawConfirm')}</p>
          <Field label={t('policies.transitionComment')}>
            <Input value={withdrawComment} onChange={(e) => setWithdrawComment(e.target.value)} />
          </Field>
        </Modal>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Requested → decided, outside the form
// ---------------------------------------------------------------------------

/** The figures every requested → decided bar of this request shares: the
 * engine's recommendation in the request's currency and the limit in force on
 * this scope today. */
function useBarFigures(request: LimitRequestWithRefs) {
  const assessments = useAssessments(request.entity_id)
  const effective = useEffectiveLimits(requestScopeFilter(request))
  const latest = assessments.data?.[0] ?? null
  const suggested = useSuggestedInCurrency(
    latest?.suggested_limit ?? null,
    latest?.limit_currency ?? null,
    request.currency_code,
  )
  const current = effective.data?.[0] ?? null
  const currentAmount =
    current && current.currency_code === request.currency_code && current.approved_amount !== null
      ? Number(current.approved_amount)
      : null
  return { recommended: suggested.value, current, currentAmount }
}

/** Where the request stands against what was asked, when this person is not
 * deciding it: the effective decision on the scope, if any. */
function OutcomeCard({ request }: { request: LimitRequestWithRefs }) {
  const { t } = useTranslation()
  const { recommended, current, currentAmount } = useBarFigures(request)
  const outcome = current?.outcome
  const taken =
    outcome === 'approved' || outcome === 'partial' || outcome === 'declined' ? outcome : null
  return (
    <Card className="flex flex-col gap-4 p-5">
      <SectionTitle>{t('limits.bar.title')}</SectionTitle>
      <DecisionBar
        currency={request.currency_code}
        requested={Number(request.requested_amount)}
        recommended={recommended}
        current={null}
        decision={
          current
            ? { amount: currentAmount, outcome: taken, live: false }
            : null
        }
      />
      {!current && <p className="text-small text-slate-500">{t('limits.bar.noDecision')}</p>}
    </Card>
  )
}

// ---------------------------------------------------------------------------
// Request card + timeline
// ---------------------------------------------------------------------------

function RequestCard({ request, locale }: { request: LimitRequestWithRefs; locale: string }) {
  const { t, i18n } = useTranslation()

  const timeline: { key: string; at: string | null }[] = [
    { key: 'created', at: request.created_at },
    { key: 'submitted', at: request.submitted_at },
    { key: 'decided', at: request.decided_at },
    { key: 'withdrawn', at: request.withdrawn_at },
  ]

  return (
    <Card className="p-5">
      <SectionTitle className="mb-3">{t('limits.requestCard')}</SectionTitle>
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-body sm:grid-cols-[minmax(10rem,14rem)_1fr] sm:gap-x-8 sm:gap-y-3">
        <dt className="text-slate-500">{t('limits.fields.buyer')}</dt>
        <dd>
          <Link to={`/entities/${request.entity_id}`} className="text-accent-700 hover:underline">
            {request.legal_entities?.name ?? EM_DASH}
          </Link>
          {/* Is this buyer part of a group we are already exposed to? */}
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <GroupChip entityId={request.entity_id} />
            {/* 0091: a sanction or a possible sanctions match on the buyer */}
            <SanctionsMark entityId={request.entity_id} />
          </div>
        </dd>
        {request.policy_id ? (
          <>
            <dt className="text-slate-500">{t('policies.fields.policyNumber')}</dt>
            <dd>
              <Link
                to={`/policies/${request.policy_id}`}
                className="text-accent-700 hover:underline"
              >
                {request.policies?.policy_number ?? EM_DASH}
              </Link>
              <span className="block text-slate-500">
                {request.policies?.legal_entities?.name ?? ''}
              </span>
            </dd>
          </>
        ) : (
          <>
            {/* Before bind the limit lives in the submission (limit scope). */}
            <dt className="text-slate-500">{t('limits.fromSubmission')}</dt>
            <dd>
              {request.insurance_request_id ? (
                <Link
                  to={`/requests/${request.insurance_request_id}`}
                  className="text-accent-700 hover:underline"
                >
                  {request.insurance_requests?.request_number ?? EM_DASH}
                </Link>
              ) : (
                EM_DASH
              )}
              <span className="block text-slate-500">
                {request.insurance_requests?.legal_entities?.name ?? ''}
              </span>
              <span className="mt-0.5 block text-caption text-slate-500">
                {t('limits.preBindScope')}
              </span>
            </dd>
          </>
        )}
        <dt className="text-slate-500">{t('limits.fields.requestedAmount')}</dt>
        <dd>
          <span className="num font-semibold">
            {formatAmount(Number(request.requested_amount), locale)} {request.currency_code}
          </span>
        </dd>
        <dt className="text-slate-500">{t('limits.fields.paymentTerms')}</dt>
        <dd>
          {request.requested_payment_terms_days !== null
            ? t('policies.terms.days', { count: request.requested_payment_terms_days })
            : EM_DASH}
        </dd>
        <dt className="text-slate-500">{t('limits.fields.justification')}</dt>
        <dd className="text-slate-700">{request.justification || EM_DASH}</dd>
        {request.withdraw_comment && (
          <>
            <dt className="text-slate-500">{t('limits.fields.withdrawComment')}</dt>
            <dd className="text-slate-700">{request.withdraw_comment}</dd>
          </>
        )}
        {request.withdrawn_via === 'portal' && (
          <>
            <dt className="text-slate-500">{t('limits.timeline.withdrawn')}</dt>
            <dd className="text-slate-700">{t('limits.changes.withdrawnByPolicyholder')}</dd>
          </>
        )}
        {request.replaces_request_id && (
          <>
            <dt className="text-slate-500">{t('limits.changes.replaces')}</dt>
            <dd>
              <Link
                to={`/limits/${request.replaces_request_id}`}
                className="text-accent-700 hover:underline"
              >
                {t('limits.changes.openReplaced')}
              </Link>
            </dd>
          </>
        )}
      </dl>

      <ol className="mt-4 flex flex-wrap gap-x-6 gap-y-1 border-t border-slate-100 pt-3">
        {timeline
          .filter((step) => step.at)
          .map((step) => (
            <li key={step.key} className="text-caption text-slate-500">
              <span className="font-medium text-slate-700">{t(`limits.timeline.${step.key}`)}</span>{' '}
              {step.at ? formatMoment(step.at, i18n.language) : EM_DASH}
            </li>
          ))}
      </ol>
    </Card>
  )
}

// ---------------------------------------------------------------------------
// Buyer snapshot panel
// ---------------------------------------------------------------------------

function BuyerSnapshot({ request, locale }: { request: LimitRequestWithRefs; locale: string }) {
  const { t } = useTranslation()
  const assessments = useAssessments(request.entity_id)
  const { data: gradeBands } = useGradeScale()
  const effective = useEffectiveLimits(requestScopeFilter(request))
  const { data: marks } = useSystemDecisionMarks()

  const latest = assessments.data?.[0] ?? null
  const current = effective.data?.[0] ?? null
  const { data: windowHours } = useSalesWindowHours()
  const nowIso = new Date().toISOString()

  return (
    <Card className="flex flex-col gap-4 p-5">
      <SectionTitle>{t('limits.buyerSnapshot')}</SectionTitle>

      {latest ? (
        <>
          {latest.rating_score === null ? (
            // A manual grade (0073) has no score to place on the scale.
            <p className="text-small text-slate-600">
              {t('rating.proposals.manualGrade', { grade: latest.rating_grade })}
              {latest.manual_reason && <> — «{latest.manual_reason}»</>}
            </p>
          ) : (
            <GradeScale
              score={Number(latest.rating_score)}
              grade={latest.rating_grade}
              bands={gradeBands}
              size="compact"
            />
          )}
          <div className="text-small">
            <span className="text-slate-500">{t('report.calculatedLimit')}: </span>
            <SuggestedLimit
              amount={latest.suggested_limit}
              from={latest.limit_currency}
              to={request.currency_code}
              className="font-semibold"
            />
          </div>
        </>
      ) : (
        <p className="text-small text-slate-500">{t('report.noAssessment')}</p>
      )}

      {/* The buyer's sector and country, with their badges (Prompt 31). */}
      <BuyerRiskFacts entityId={request.entity_id} />

      <Link
        to={`/entities/${request.entity_id}`}
        className="text-small font-medium text-accent-700 hover:underline"
      >
        {t('limits.openBuyerCard')} →
      </Link>

      {current && (
        <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-small">
          <p className="text-slate-500">{t('limits.currentEffective')}</p>
          <p className="mt-0.5">
            <Badge tone={outcomeTone(current.outcome)}>
              {t(`limits.outcomes.${current.outcome}`)}
            </Badge>{' '}
            <span className="num font-semibold">
              {current.approved_amount !== null
                ? `${formatAmount(Number(current.approved_amount), locale)} ${current.currency_code}`
                : EM_DASH}
            </span>
            <span className="ml-2 whitespace-nowrap text-slate-500">
              {current.valid_until
                ? t('limits.validUntil', { date: formatDate(current.valid_until, locale) })
                : t('limits.untilReview')}
            </span>
          </p>
          {marks?.get(current.decision_id) && (
            <p className="mt-1">
              <DecisionMark reasonKey={marks.get(current.decision_id)} />
            </p>
          )}
          {current.commercially_adjusted && (
            <p className="num mt-1 text-caption text-slate-500">
              {t('limits.stagePair', {
                credit: formatAmount(Number(current.credit_amount), locale),
                commercial: formatAmount(Number(current.approved_amount), locale),
              })}
            </p>
          )}
          <p className="mt-2">
            <ReleaseBadge facts={current} salesWindowHours={windowHours ?? 24} nowIso={nowIso} />
          </p>
          <p className="mt-1 text-caption text-warn-500">{t('limits.willSupersede')}</p>
        </div>
      )}
    </Card>
  )
}

// ---------------------------------------------------------------------------
// Decision form
// ---------------------------------------------------------------------------

function DecisionForm({
  request,
  onNotice,
}: {
  request: LimitRequestWithRefs
  onNotice: (message: string) => void
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const decide = useDecideLimitRequest()
  const sendForValidation = useSubmitLimitForValidation()
  // The send-to-validation dialog: opened by the author, or by the database
  // answering `needs_validation` to a decision beyond their authority.
  const [validationOpen, setValidationOpen] = useState<{ needs: NeedsValidation | null } | null>(
    null,
  )
  const assessments = useAssessments(request.entity_id)

  const [chosenOutcome, setOutcome] = useState<'approved' | 'partial' | 'declined' | null>(
    null,
  )
  const [amount, setAmount] = useState('')
  const [validFrom, setValidFrom] = useState(new Date().toISOString().slice(0, 10))
  const [validUntil, setValidUntil] = useState('')
  const [conditions, setConditions] = useState<ConditionInput[]>([])
  const [comment, setComment] = useState('')
  // null = untouched: the buyer's current rating.
  const [pickedAssessment, setAssessmentId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [escalatedInfo, setEscalatedInfo] = useState<string | null>(null)

  const currency = request.currency_code
  const latest = assessments.data?.[0] ?? null
  const assessmentId = pickedAssessment ?? latest?.id ?? ''
  const bar = useBarFigures(request)
  // Prompt 31: a sanctioned company or country gets no cover — only a
  // decline remains (the database refuses the rest whatever is sent) — and
  // the cover matrix may need a higher authority rank than the decider's.
  const { ctx: risk } = useDecisionRisk(request.entity_id)
  const coverBlocked = Boolean(risk?.cover_block)
  // Nothing is chosen for the decider: an approval is theirs to state.
  const outcome =
    chosenOutcome && outcomeBlocked(chosenOutcome, risk) ? 'declined' : chosenOutcome
  const choose = (next: 'approved' | 'partial' | 'declined') => {
    // «Approved» means what was asked; a partial amount is always typed.
    if (next !== chosenOutcome) {
      setAmount(next === 'approved' ? amountToPlain(request.requested_amount) : '')
    }
    setOutcome(next)
  }

  // The band comes from the assessment the decision is based on; with none
  // chosen the SQL function judges the decision as 'unrated'.
  const chosenAssessment = assessments.data?.find((a) => a.id === assessmentId) ?? null
  const band = bandForGrade(chosenAssessment?.rating_grade)
  const { data: myAuthority } = useMyAuthorityUzs(band)
  const { data: rates } = useLatestRatesFor(currency)
  const parsedAmount = parseAmount(amount) ?? Number.NaN
  const amountValid = Number.isFinite(parsedAmount) && parsedAmount > 0
  const needsAmount = outcome === 'approved' || outcome === 'partial'

  // Where this decision would leave the whole group. The scope of the request
  // being decided is netted off, because the new decision supersedes it rather
  // than adding to it - the SQL preflight does that netting, not this call.
  const { data: groupCheck } = useGroupPreflight({
    entityId: request.entity_id,
    amount: needsAmount && amountValid ? parsedAmount : null,
    currency,
    excludeScope: request.policy_id ?? request.insurance_request_id,
  })

  const todayIso = new Date().toISOString().slice(0, 10)
  const check = useMemo(
    () =>
      needsAmount && amountValid
        ? preflight(parsedAmount, currency, band, myAuthority ?? 0, rates ?? [], todayIso)
        : null,
    [needsAmount, amountValid, parsedAmount, currency, band, myAuthority, rates, todayIso],
  )

  // The cover matrix alone may send an approval up the levels (0085): the
  // database answers needs_validation, so the form offers only that.
  const rankRequired = needsAmount && rankShort(risk)
  const overAuthority = (check !== null && check.withinAuthority === false) || rankRequired

  const handleDecide = async () => {
    if (!outcome) return
    setError(null)
    setEscalatedInfo(null)
    try {
      const result = await decide.mutateAsync({
        requestId: request.id,
        outcome,
        amount: needsAmount ? parsedAmount : null,
        currency,
        validFrom,
        validUntil: validUntil || null,
        conditions: conditions.filter((c) => c.description.trim()),
        comment: comment.trim() || null,
        assessmentId: assessmentId || null,
      })
      if (result.result === 'needs_validation') {
        // Nothing was recorded: beyond authority it can only go to a
        // validator. The dialog opens with this very proposal.
        setValidationOpen({ needs: result })
      } else if (result.result === 'group_limit_exceeded') {
        // Not an error: the database escalated the request so a wider
        // authority can weigh the whole group.
        setEscalatedInfo(
          t('groups.escalatedResult', {
            after: formatAmount(Number(result.group.exposure_after_uzs), locale),
            limit: formatAmount(Number(result.group.group_limit_uzs ?? 0), locale),
          }),
        )
      }
    } catch (failure) {
      // A refusal the database makes on purpose is named; only an unknown
      // failure gets the generic decision message.
      setError(t(refusalOr(failure, 'limits.decideFailed')))
    }
  }

  return (
    <Card className="flex flex-col gap-4 p-5">
      <SectionTitle>{t('limits.decisionTitle')}</SectionTitle>

      <div className="flex gap-2">
        {(['approved', 'partial', 'declined'] as const).map((o) => (
          <button
            key={o}
            type="button"
            aria-pressed={outcome === o}
            onClick={() => choose(o)}
            // No cover for a sanctioned party: only the decline stays.
            disabled={outcomeBlocked(o, risk)}
            title={outcomeBlocked(o, risk) ? t('risk.decision.approveBlocked') : undefined}
            className={`rounded-md border px-3 py-2 text-small font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
              outcome === o
                ? 'border-accent-600 bg-accent-50 text-accent-700'
                : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300'
            }`}
          >
            {t(`limits.outcomes.${o}`)}
          </button>
        ))}
      </div>
      {coverBlocked && (
        <p className="text-small text-neg-500" role="note">
          {t('risk.decision.approveBlocked')}
        </p>
      )}

      {needsAmount && (
        <div className="grid gap-3 md:grid-cols-2">
          <Field label={t('limits.fields.approvedAmount')}>
            <AmountInput value={amount} onChange={setAmount} suffix={currency} />
            {latest && (
              <p className="mt-0.5 text-caption text-slate-500">
                {t('report.calculatedLimit')}:{' '}
                <SuggestedLimit
                  amount={latest.suggested_limit}
                  from={latest.limit_currency}
                  to={currency}
                />
              </p>
            )}
          </Field>
          <Field label={t('limits.fields.basedOnAssessment')} hint={t('limits.assessmentHint')}>
            <Select value={assessmentId} onChange={(e) => setAssessmentId(e.target.value)}>
              <option value="">{t('common.notSelected')}</option>
              {(assessments.data ?? []).map((a) => (
                <option key={a.id} value={a.id}>
                  {formatDate(a.created_at, locale)} · {a.rating_grade} ·{' '}
                  {a.suggested_limit === null
                    ? t('rating.proposals.manual')
                    : `${formatAmount(Number(a.suggested_limit), locale)} ${a.limit_currency ?? ''}`}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('limits.fields.validFrom')}>
            <DateInput value={validFrom} onChange={setValidFrom} />
          </Field>
          <Field label={t('limits.fields.validUntil')} hint={t('limits.validUntilHint')}>
            <DateInput value={validUntil} onChange={setValidUntil} min={validFrom || undefined} />
          </Field>
        </div>
      )}

      {/* Where this decision leaves things (Prompt 30): requested →
          deciding on one scale, then the authority and the group limit as
          meters — the same numbers the database refuses on. */}
      <div className="flex flex-col gap-5 rounded-md bg-slate-50 p-4">
        <DecisionBar
          currency={currency}
          requested={Number(request.requested_amount)}
          recommended={bar.recommended}
          current={bar.currentAmount}
          decision={
            outcome
              ? { amount: needsAmount && amountValid ? parsedAmount : null, outcome, live: true }
              : null
          }
        />
        {check && <AuthorityMeter check={check} currency={currency} />}
        <GroupMeter preflight={groupCheck} />
      </div>

      {needsAmount && <ConditionsRepeater conditions={conditions} onChange={setConditions} />}

      {outcome && (
        <Field label={t('policies.transitionComment')}>
          <Textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={2} />
        </Field>
      )}

      {escalatedInfo && (
        <div
          className="rounded-md border border-warn-500/30 bg-warn-50 px-4 py-3 text-small text-warn-500"
          role="status"
        >
          {escalatedInfo}
        </div>
      )}
      {error && (
        <p className="text-small text-neg-500" role="alert">
          {error}
        </p>
      )}

      {!outcome && <p className="text-small text-slate-500">{t('limits.chooseOutcome')}</p>}

      <div className={outcome ? 'flex flex-wrap items-center gap-3' : 'hidden'}>
        {/* Beyond authority the decision cannot be taken here at all: the
            one thing to do is send it for validation. */}
        {overAuthority ? (
          <Button
            onClick={() => setValidationOpen({ needs: null })}
            disabled={needsAmount && !amountValid}
          >
            {t('limits.validation.send')}
          </Button>
        ) : (
          <>
            <Button
              onClick={() => void handleDecide()}
              disabled={needsAmount && !amountValid}
              loading={decide.isPending}
              variant={outcome === 'declined' ? 'danger' : 'primary'}
            >
              {t('limits.actions.decide')}
            </Button>
            <Button
              variant="secondary"
              onClick={() => setValidationOpen({ needs: null })}
              disabled={needsAmount && !amountValid}
            >
              {t('limits.validation.send')}
            </Button>
          </>
        )}
        {needsAmount && !amountValid && (
          <span className="text-small text-slate-500">{t('limits.amountRequired')}</span>
        )}
      </div>

      {validationOpen && outcome && (
        <SendForValidationModal
          requestId={request.id}
          stream="credit"
          band={validationOpen.needs?.grade_band ?? band}
          amount={needsAmount ? parsedAmount : null}
          currency={currency}
          kind={
            validationOpen.needs || rankRequired
              ? 'required'
              : validationKind({
                  amountUzs: needsAmount ? (check?.amountUzs ?? null) : null,
                  authorityUzs: check?.authorityUzs ?? null,
                })
          }
          figures={
            validationOpen.needs
              ? {
                  amountUzs: Number(validationOpen.needs.amount_uzs),
                  authorityUzs: Number(validationOpen.needs.authority_uzs),
                }
              : null
          }
          proposal={
            <span className="inline-flex flex-wrap items-center gap-2">
              <Badge tone={outcomeTone(outcome)}>{t(`limits.outcomes.${outcome}`)}</Badge>
              {needsAmount && amountValid && (
                <span className="num font-semibold">
                  {formatAmount(parsedAmount, locale)} {currency}
                </span>
              )}
              <span className="text-slate-500">
                {t('limits.validation.bandOf', {
                  band: t(`limits.bands.${validationOpen.needs?.grade_band ?? band}`),
                })}
              </span>
            </span>
          }
          pending={sendForValidation.isPending}
          onClose={() => setValidationOpen(null)}
          onSubmit={async (validationComment, destination) => {
            await sendForValidation.mutateAsync({
              requestId: request.id,
              outcome,
              amount: needsAmount ? parsedAmount : null,
              currency,
              validFrom,
              validUntil: validUntil || null,
              conditions: conditions.filter((c) => c.description.trim()),
              // One comment travels with the proposal: the note to the
              // level, else the decision's own comment.
              comment: validationComment ?? (comment.trim() || null),
              assessmentId: assessmentId || null,
            })
            setValidationOpen(null)
            onNotice(t('limits.validation.sent', { name: destination }))
          }}
        />
      )}
    </Card>
  )
}

// ---------------------------------------------------------------------------
// Authority and group meters
// ---------------------------------------------------------------------------

/** The decider's authority for the band, against this decision in UZS — the
 * conversion rule of decide_limit_request (authority.ts mirrors it). */
function AuthorityMeter({ check, currency }: { check: AuthorityPreflight; currency: string }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const band = t(`limits.bands.${check.band}`)
  return (
    <Meter
      label={t('limits.meters.authority', { band })}
      value={check.amountUzs}
      cap={check.authorityUzs}
      tone={
        check.withinAuthority === null
          ? 'unknown'
          : check.withinAuthority
            ? meterState(check.amountUzs, check.authorityUzs).tone
            : 'over'
      }
      figure={
        check.amountUzs === null || check.authorityUzs === null
          ? undefined
          : t('limits.meters.ofUzs', {
              value: formatAmount(check.amountUzs, locale, 0),
              cap: formatAmount(check.authorityUzs, locale, 0),
            })
      }
      note={
        check.withinAuthority === null
          ? t('limits.preflight.missingRate', { currency })
          : check.withinAuthority
            ? t('limits.meters.withinNote')
            : t('limits.meters.exceedsNote')
      }
    />
  )
}

/** The group's exposure after this decision against its limit (the SAME
 * tci.group_exposure_preflight the decision runs). Without a group limit the
 * words alone say where the group stands. */
function GroupMeter({ preflight }: { preflight: GroupPreflight | null | undefined }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  if (!preflight || !preflight.has_group_limit || preflight.group_limit_uzs === null) {
    return <GroupPreflightNotice preflight={preflight} />
  }
  const after = Number(preflight.exposure_after_uzs)
  const cap = Number(preflight.group_limit_uzs)
  const state = preflightState(preflight)
  return (
    <Meter
      label={t('limits.meters.group', { members: preflight.group_size })}
      value={after}
      cap={cap}
      base={Number(preflight.exposure_uzs)}
      tone={state.kind === 'over' ? 'over' : state.kind === 'warn' ? 'near' : 'ok'}
      figure={t('limits.meters.ofUzs', {
        value: formatAmount(after, locale, 0),
        cap: formatAmount(cap, locale, 0),
      })}
      note={
        <>
          {state.kind === 'over'
            ? t('limits.meters.groupOverNote')
            : state.kind === 'warn'
              ? t('limits.meters.groupNearNote', {
                  pct: Number(preflight.utilisation_pct ?? 0).toFixed(1),
                })
              : t('limits.meters.groupWithinNote')}
          {preflight.missing_rates > 0 && (
            <> {t('groups.preflight.missingRates', { count: preflight.missing_rates })}</>
          )}
        </>
      }
    />
  )
}

// ---------------------------------------------------------------------------
// Conditions repeater
// ---------------------------------------------------------------------------

function ConditionsRepeater({
  conditions,
  onChange,
}: {
  conditions: ConditionInput[]
  onChange: (next: ConditionInput[]) => void
}) {
  const { t } = useTranslation()

  const update = (index: number, patch: Partial<ConditionInput>) =>
    onChange(conditions.map((c, i) => (i === index ? { ...c, ...patch } : c)))

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <span className="text-small font-medium text-slate-600">
          {t('limits.fields.conditions')}
        </span>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => onChange([...conditions, { condition_type: 'other', description: '' }])}
        >
          <Plus />
          {t('limits.addCondition')}
        </Button>
      </div>
      {conditions.length === 0 ? (
        <p className="text-caption text-slate-500">{t('limits.noConditions')}</p>
      ) : (
        <div className="flex flex-col gap-2">
          {conditions.map((c, index) => (
            <div key={index} className="grid grid-cols-[170px_1fr_auto] items-center gap-2">
              <Select
                value={c.condition_type}
                onChange={(e) =>
                  update(index, {
                    condition_type: e.target.value as ConditionInput['condition_type'],
                  })
                }
              >
                {CONDITION_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {t(`limits.conditionTypes.${type}`)}
                  </option>
                ))}
              </Select>
              <Input
                value={c.description}
                onChange={(e) => update(index, { description: e.target.value })}
                placeholder={t('limits.conditionPlaceholder')}
              />
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onChange(conditions.filter((_, i) => i !== index))}
                aria-label={t('common.delete')}
                title={t('common.delete')}
              >
                <X />
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// The engine's suggested limit, in the request's currency
// ---------------------------------------------------------------------------

function SuggestedLimit({
  amount,
  from,
  to,
  className = '',
}: {
  amount: number | string | null
  /** Null for a manual rating (0073): it recommends no limit. */
  from: string | null
  to: string
  className?: string
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const suggested = useSuggestedInCurrency(amount, from, to)

  if (suggested.original === null) return <span className={`num ${className}`}>{EM_DASH}</span>
  const original = `${formatAmount(suggested.original, locale)} ${from}`
  if (suggested.state === 'same' || suggested.state === 'loading')
    return <span className={`num ${className}`}>{original}</span>
  if (suggested.state === 'noRate') {
    return (
      <span className={className}>
        <span className="num">{original}</span>{' '}
        <span className="font-normal text-warn-500">
          {t('limits.suggestedNoRate', { currency: to })}
        </span>
      </span>
    )
  }
  return (
    <span className={`num ${className}`}>
      {t('limits.suggestedConverted', {
        converted: `${formatAmount(suggested.value ?? 0, locale)} ${to}`,
        original,
      })}
    </span>
  )
}
