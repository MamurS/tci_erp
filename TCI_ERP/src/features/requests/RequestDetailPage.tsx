/** Submission page: its stages, the work in tabs (buyers and terms, the offer,
 * the contract, the history) and, beside every tab, one case panel with the
 * year's premium, what is ready and the moves open now. */

import { Ban } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import { Badge, Button, Callout, Card, DetailHeader, EmptyState, Field, LinkButton, Modal, Spinner, StatusTimeline, Tabs, Textarea } from '../../components/ui'
import { refusalOr } from '../../lib/optimistic'
import { useAuth } from '../../auth/AuthContext'
import { EM_DASH } from '../../lib/format'
import { pickParam } from '../../lib/deepLink'
import { DEEP_LINK_SCROLL_MARGIN, useDeepLinkFocus } from '../../lib/useDeepLinkFocus'
import {
  useAdvanceInsuranceRequest,
  useInsuranceRequest,
  useRequestBuyers,
  useRequestCreditCoverage,
} from './api'
import { BindPolicyModal } from './BindPolicyModal'
import { BuyerPackageTable } from './BuyerPackageTable'
import { ConcentrationPanel } from '../risk/integrationConcentration'
import { EntityResolutionSection } from './EntityResolutionSection'
import { ProposedTermsSection } from './ProposedTermsSection'
import { RequestHistoryTimeline } from './RequestHistoryTimeline'
import { REQUEST_STAGES, REQUEST_TABS, readiness, requestTab, stageIndex } from './caseFile'
import { RequestCasePanel } from './RequestCasePanel'
import { SalesWindowPanel } from './SalesWindowPanel'
import { TariffCard } from '../tariff/TariffCard'
import { DraftContractSection } from '../wording'
import { OfferSection } from '../offers/OfferSection'
import { bindBlocker, canBindAs } from './bind'
import {
  creditComplete,
  entitiesResolved,
  statusTone,
  transitionOffers,
} from './machine'
import type { InsuranceRequestStatus } from './types'

/** The sections `?focus=` may name; each is the `id` of its wrapper. */
const REQUEST_FOCUS_TARGETS = ['sales-window', 'buyers', 'offer'] as const

export function RequestDetailPage() {
  const { t } = useTranslation()
  const { id = '' } = useParams()
  const { session, roles } = useAuth()

  const { data: request, isLoading } = useInsuranceRequest(id)
  const { data: buyers } = useRequestBuyers(id)
  const { data: creditCoverage } = useRequestCreditCoverage(id)
  const advance = useAdvanceInsuranceRequest()

  const [pending, setPending] = useState<InsuranceRequestStatus | null>(null)
  const [binding, setBinding] = useState(false)
  const [comment, setComment] = useState('')
  const [actionError, setActionError] = useState<string | null>(null)

  // ?focus=sales-window|buyers (the Agenda's links) lands on that section once
  // the buyers are in — the resolution section above them depends on them and
  // would otherwise push the target down after the scroll. With
  // &decision=<id> the sales window is scrolled to and that decision's row is
  // the one ringed; nothing is opened (holding stays a deliberate click).
  const [searchParams, setSearchParams] = useSearchParams()
  const named = pickParam(searchParams.get('focus'), REQUEST_FOCUS_TARGETS)
  const decisionId = named !== 'buyers' ? searchParams.get('decision') : null
  // A decision lives in the sales window, so naming one implies it.
  const focus = named ?? (decisionId ? 'sales-window' : null)
  const tab = requestTab(searchParams.get('tab'), focus)
  useDeepLinkFocus(focus, { ready: buyers !== undefined, highlight: !decisionId })
  useDeepLinkFocus(decisionId ? `decision-${decisionId}` : null, {
    ready: buyers !== undefined,
    scroll: false,
  })

  const facts = useMemo(
    () => ({
      entitiesResolved: entitiesResolved(buyers ?? []),
      creditComplete: creditComplete(buyers ?? [], creditCoverage ?? new Set<string>()),
    }),
    [buyers, creditCoverage],
  )

  if (isLoading) return <Spinner label={t('common.loading')} />
  if (!request) {
    return (
      <EmptyState
        title={t('requests.notFound')}
        action={
          <LinkButton to="/requests" variant="secondary">
            {t('requests.backToQueue')}
          </LinkButton>
        }
      />
    )
  }

  const isCreator = request.created_by === session?.user.id
  const moves = transitionOffers(request.status, roles, isCreator, facts).filter((o) => o.allowedByRole)
  // A decline always needs its reason, so it opens the comment modal too.
  const needsComment = (to: InsuranceRequestStatus) => to === 'declined' || to === 'withdrawn'

  const runTransition = async (to: InsuranceRequestStatus, withComment: string | null) => {
    setActionError(null)
    // The status paints at once (optimistic, api.ts); a confirmation closes
    // at once too and reopens, comment kept, if the database refuses.
    setPending(null)
    try {
      await advance.mutateAsync({ requestId: request.id, to, comment: withComment })
      setComment('')
    } catch (failure) {
      setActionError(t(refusalOr(failure, 'requests.transitionFailed')))
      if (needsComment(to)) setPending(to)
    }
  }

  const stage = stageIndex(request.status)

  return (
    <div>
      <DetailHeader
        eyebrow={t('requests.eyebrow')}
        title={request.request_number}
        status={<Badge tone={statusTone(request.status)}>{t(`requests.statuses.${request.status}`)}</Badge>}
        meta={[
          <Link key="a" to={`/entities/${request.entity_id}`} className="text-accent-600 hover:underline">
            {request.legal_entities?.name ?? EM_DASH}
          </Link>,
          request.bound_policy_id && (
            <Link key="p" to={`/policies/${request.bound_policy_id}`} className="text-accent-600 hover:underline">
              {t('requests.bind.boundPolicyLink')}
            </Link>
          ),
        ]}
      />

      {stage !== null && (
        <Card className="mb-5 px-3 py-4">
          <StatusTimeline
            label={t('requests.stages.label')}
            steps={REQUEST_STAGES.map((k) => t(`requests.stages.${k}`))}
            current={stage}
          />
        </Card>
      )}

      {(actionError || request.decline_reason) && (
        <div className="mb-5 flex flex-col gap-3">
          {actionError && <Callout tone="neg" title={actionError} />}
          {request.decline_reason && (
            <Callout tone="neg" title={t('requests.fields.declineReason')}>
              {request.decline_reason}
            </Callout>
          )}
        </div>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        {/* On a phone what is ready and the next step come first. */}
        <aside className="order-1 min-w-0 xl:sticky xl:top-20 xl:order-3 xl:max-h-[calc(100vh-6rem)] xl:overflow-y-auto">
          <RequestCasePanel
            request={request}
            buyers={buyers ?? []}
            ready={readiness(request, buyers ?? [], creditCoverage ?? new Set<string>())}
            moves={moves}
            onMove={(to) => {
              if (needsComment(to)) {
                setPending(to)
                setComment('')
              } else {
                void runTransition(to, null)
              }
            }}
            onBind={canBindAs(roles) && bindBlocker(request) === null ? () => setBinding(true) : null}
            busy={advance.isPending ? (advance.variables?.to ?? null) : null}
          />
        </aside>
        <div className="order-2 min-w-0 xl:order-1 xl:col-span-2">
          <Tabs
            tabs={REQUEST_TABS.map((key) => ({ key, label: t(`requests.sections.${key}`) }))}
            active={tab}
            onChange={(key) => setSearchParams(key === 'work' ? {} : { tab: key }, { replace: true })}
          />
        </div>
        {/* The wrappers carry the ?focus= targets and have no look of their own. */}
        <div className="order-3 flex min-w-0 flex-col gap-5 xl:order-2">
          {tab === 'work' && (
            <>
              <EntityResolutionSection request={request} buyers={buyers ?? []} />
              {request.status === 'sales_confirmation' && (
                <div id="sales-window" className={`rounded-lg ${DEEP_LINK_SCROLL_MARGIN}`}>
                  <SalesWindowPanel request={request} buyers={buyers ?? []} />
                </div>
              )}
              <div id="buyers" className={`rounded-lg ${DEEP_LINK_SCROLL_MARGIN}`}>
                <BuyerPackageTable request={request} buyers={buyers ?? []} />
              </div>
              <ProposedTermsSection request={request} />
              {/* What the cover should cost, and whether the rate pays for it (0120). */}
              <TariffCard scope="submission" id={request.id} terms={request} version={request.status} />
              {/* Prompt 31: the package by sector grade and country category. */}
              <ConcentrationPanel scope="submission" id={request.id} />
            </>
          )}
          {/* The commercial offer published to the client (0058). */}
          {tab === 'offer' && (
            <div id="offer" className={`rounded-lg ${DEEP_LINK_SCROLL_MARGIN}`}>
              <OfferSection
                requestId={request.id}
                requestStatus={request.status}
                entityId={request.entity_id}
                termsReady={Boolean(
                  request.product_structure && request.currency_code && request.premium_rate_pct !== null &&
                    request.minimum_premium !== null,
                )}
              />
            </div>
          )}
          {tab === 'contract' && (
            <DraftContractSection
              target={{ requestId: request.id }}
              reference={request.request_number}
              countryCode={request.legal_entities?.country_code ?? null}
              product={request.product_structure}
            />
          )}
          {tab === 'history' && <RequestHistoryTimeline requestId={request.id} notes={request.notes} />}
        </div>
      </div>

      {binding && (
        <BindPolicyModal request={request} open onClose={() => setBinding(false)} />
      )}

      {pending && (
        <Modal
          beside
          icon={<Ban />}
          tone="danger"
          open
          onClose={() => setPending(null)}
          title={t(`requests.transitions.${pending}`)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setPending(null)}>
                {t('common.cancel')}
              </Button>
              <Button
                variant="danger"
                disabled={pending === 'declined' && !comment.trim()}
                loading={advance.isPending}
                title={pending === 'declined' && !comment.trim() ? t('requests.guards.declineNeedsReason') : undefined}
                onClick={() => void runTransition(pending, comment.trim() || null)}
              >
                {t(`requests.transitions.${pending}`)}
              </Button>
            </>
          }
        >
          <p className="text-body text-slate-600">{t(`requests.confirm.${pending}`)}</p>
          <Field
            label={
              pending === 'declined'
                ? `${t('requests.fields.declineReason')} *`
                : t('policies.transitionComment')
            }
          >
            <Textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={3} />
          </Field>
        </Modal>
      )}
    </div>
  )
}
