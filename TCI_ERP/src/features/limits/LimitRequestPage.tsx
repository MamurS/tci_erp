/**
 * Limit request page: request card + status timeline, buyer snapshot
 * (grade, calculated limit, current effective limit), and the decision
 * form (DecisionForm.tsx).
 *
 * Since 0060 a decision beyond the decider's authority is not recorded: it
 * is sent to a named validator («Отправить на валидацию»), and while a step
 * is pending the page says with whom, the validator gets their panel here
 * (?focus=validation), and the chain is listed under «Валидация».
 */

import { ShieldCheck, Undo2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import {
  Badge,
  Button,
  Card,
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
  Modal,
  Spinner,
  SectionTitle,
  Tabs,
} from '../../components/ui'
import { useDock } from '../../components/ui/dock'
import { useLatestRatings } from '../entities/api'
import { useAuth } from '../../auth/AuthContext'
import { numberText } from '../../lib/gradeScore'
import { bandForGrade, hasRole } from '../../lib/roles'
import { EM_DASH, formatAmount, formatDate, formatMoment } from '../../lib/format'
import { useGradeScale } from '../../lib/gradeScale'
import { pickParam } from '../../lib/deepLink'
import { refusalOr } from '../../lib/optimistic'
import { DEEP_LINK_SCROLL_MARGIN, useDeepLinkFocus } from '../../lib/useDeepLinkFocus'
import { useAssessments } from '../entities/rating/assessmentsApi'
import {
  useEffectiveLimits,
  useLimitRequest,
  useSalesWindowHours,
  useStartLimitReview,
  useSubmitLimitRequest,
  useWithdrawLimitRequest,
} from './api'
import { BuyerDossier } from './BuyerDossier'
import { DecisionBar } from './DecisionBar'
import { DecisionForm } from './DecisionForm'
import { SuggestedLimit } from './SuggestedLimit'
import { useBarFigures } from './useBarFigures'
import { useLimitQueue } from './workbench/api'
import { requestsToDecide } from './workbench/queueOrder'
import { WorkStepper } from '../../components/ui'
import { DecisionHost } from '../decisions/DecisionHost'
import { DecisionJournal } from '../decisions/DecisionJournal'
import { useDecisionHost } from '../decisions/host'
import { FinancialsTab } from '../entities/financials/FinancialsTab'
import { RatingTab } from '../entities/rating/RatingTab'
import { GroupChip, GroupTab } from '../groups'
import { useLimitDraft } from './useLimitDraft'
import { useSystemDecisionMarks } from './adtApi'
import { AutoDecisionPanel } from './AutoDecisionPanel'
import { CommercialStageSection } from './CommercialStageSection'
import { InformationSection } from './InformationSection'
import { mayWaiveInformation } from './information'
import { DecisionMark } from './DecisionMark'
import { ReleaseBadge } from './ReleaseBadge'
import {
  CommitteePanel,
  ValidationHistory,
  ValidationPanel,
  ValidationStatusLine,
} from './ValidationSection'
import { NoticeReceipts } from '../notices/NoticeReceipts'
import { RequestChangesSection } from './RequestChangesSection'
import { BuyerRiskFacts, BuyerRiskNotices } from '../risk/integrationDecision'
import { myPendingStep } from './validation'
import {
  useStepLevels,
  useStepState,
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
import type { LimitRequestWithRefs } from './types'
import { todayIso } from '../../components/ui/dateEntry'
import { deadlineOn } from './deadline'
import { fourEyesNoticeKey, fourEyesRefusal } from './fourEyes'
import { requestScopeFilter } from './types'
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
  const grades = useLatestRatings()
  const rating = grades.data?.get(request.entity_id)
  const grade = rating?.grade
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
        unit={rating?.number != null ? numberText(rating.number) : undefined}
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

/** The person's decision queue around this request, closest deadline first. */
function QueueStepper({ current }: { current: string }) {
  const { t } = useTranslation()
  const { data } = useLimitQueue()
  return (
    <WorkStepper
      current={current}
      label={t('limits.workbench.stepper')}
      items={
        data &&
        requestsToDecide(data).map((r) => ({
          id: r.request_id,
          to: `/limits/${r.request_id}?focus=decision`,
          name: r.buyer_name,
        }))
      }
    />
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
  const [view, setView] = useState<CompanyView>('request')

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
    ownInitiative: request.own_initiative,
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
    <DecisionHost entityId={request.entity_id}>
      {hasRole(roles, 'credit_underwriter') && <QueueStepper current={request.id} />}
      <HeroBand
        compact
        line="detail"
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
            <Link to="/limits" className="text-accent-700 hover:text-slate-800 hover:underline">
              {t('nav.limits')}
            </Link>
            {/* A pre-bind request has no policy yet: the submission is where
                it lives, so the trail never links to /policies/null. */}
            {request.policy_id && (
              <>
                {' / '}
                <Link
                  to={`/policies/${request.policy_id}`}
                  className="text-accent-700 hover:text-slate-800 hover:underline"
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
                  className="text-accent-700 hover:text-slate-800 hover:underline"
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
      {/* The buyer's own card, here: nobody leaves a decision to look. */}
      <Tabs
        tabs={COMPANY_VIEWS.map((key) => ({
          key,
          label: t(key === 'request' ? 'limits.requestCard' : `entities.tabs.${key}`),
        }))}
        active={view}
        onChange={(key) => setView(key as CompanyView)}
      />
      {view !== 'request' && (
        <div className="mt-5">
          <ErrorBoundary resetKey={view}>
            {view === 'financials' && <FinancialsTab entityId={request.entity_id} />}
            {view === 'rating' && <RatingTab entityId={request.entity_id} />}
            {view === 'decisions' && <DecisionJournal entityId={request.entity_id} />}
            {view === 'group' && (
              <GroupTab entityId={request.entity_id} entityName={request.legal_entities?.name ?? EM_DASH} />
            )}
          </ErrorBoundary>
        </div>
      )}
      {/* Kept, not rebuilt: the open form belongs to it. */}
      <div
        className={`mt-5 grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] ${view === 'request' ? '' : 'hidden'}`}
      >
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
              <DecisionCard request={request} auto={focus === 'decision'} onNotice={setNotice} />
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
          icon={<Undo2 />}
          tone="danger"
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
    </DecisionHost>
  )
}

/** What the system proposes, and the way to the decision, which opens beside
 * the page: the request, the buyer's accounts and earlier decisions stay. */
function DecisionCard({
  request,
  auto,
  onNotice,
}: {
  request: LimitRequestWithRefs
  /** Come to decide (?focus=decision): the form is open already. */
  auto: boolean
  onNotice: (message: string) => void
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const { active, open, close } = useDecisionHost()
  const { draft, known } = useLimitDraft(request)
  // Only where the request stays in view beside the form.
  const { possible } = useDock()
  const openNow = auto && possible
  useEffect(() => {
    if (openNow) open({ kind: 'page' })
    // Another request of the queue, another form.
    return close
  }, [openNow, open, close, request.id])
  const why = t(`limits.draft.why.${draft.why}`)
  return (
    <Card className="flex flex-col gap-4 p-5">
      <SectionTitle
        actions={
          <Button disabled={active !== null} onClick={() => open({ kind: 'page' })}>
            <ShieldCheck aria-hidden />
            {t('limits.actions.decide')}
          </Button>
        }
      >
        {t('limits.decisionTitle')}
      </SectionTitle>
      <p className="text-body text-slate-700">
        {!known
          ? t('common.loading')
          : draft.outcome
            ? t('limits.draft.decision', {
                outcome: [
                  t(`limits.outcomes.${draft.outcome}`),
                  draft.amount === null ? null : `${formatAmount(draft.amount, locale, 0)} ${request.currency_code}`,
                ]
                  .filter(Boolean)
                  .join(' · '),
                why,
              })
            : t('limits.draft.nothing', { why })}
      </p>
      {active?.kind === 'page' && (
        <DecisionForm key={request.id} request={request} onNotice={onNotice} onClose={close} />
      )}
    </Card>
  )
}

const COMPANY_VIEWS = ['request', 'financials', 'rating', 'decisions', 'group'] as const
type CompanyView = (typeof COMPANY_VIEWS)[number]

// ---------------------------------------------------------------------------
// Requested → decided, outside the form
// ---------------------------------------------------------------------------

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
      {request.own_initiative && (
        <div className="mb-3">
          <Badge>{t('limits.set.ownInitiative')}</Badge>
        </div>
      )}
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2 text-body sm:grid-cols-[minmax(10rem,14rem)_minmax(0,1fr)] sm:gap-x-8 sm:gap-y-3">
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
