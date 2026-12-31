/** Commercial stage of a limit decision: the effective credit decision with
 * an adjustment form for AMOUNT and PAYMENT TERMS only. Rating, validity
 * and conditions are not shown as inputs because commercial underwriting
 * cannot touch them — the column grants of migration 0020/0021 enforce it,
 * and this form deliberately offers nothing it would be refused.
 *
 * 0060: an INCREASE beyond the caller's commercial authority is not recorded;
 * it is sent to a commercial colleague whose authority covers it («Отправить
 * на валидацию»), and the credit decision is held meanwhile. A reduction is
 * the emergency path: never validated, never authority-checked. */

import { SlidersHorizontal } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { AmountInput, Badge, Button, Card, Chips, Field, FieldGroup, Input, Modal, SectionTitle } from '../../components/ui'
import { refusalOr } from '../../lib/optimistic'
import { parseAmount } from '../../components/ui/amount'
import { useAuth } from '../../auth/AuthContext'
import { bandForGrade, hasRole } from '../../lib/roles'
import { formatAmount, formatDate } from '../../lib/format'
import { useAssessments } from '../entities/rating/assessmentsApi'
import {
  useAdjustLimitCommercial,
  useDecisionChain,
  useEffectiveLimits,
  useLatestRatesFor,
  useMyStreamAuthorityUzs,
  useSalesWindowHours,
} from './api'
import { preflight } from './authority'
import { shareChanges } from './decisionForm'
import { AuthorityMeter, GroupMeter } from './DecisionMeters'
import { RetentionNote } from '../reinsurance/RetentionNote'
import { PaymentTermsField } from './PaymentTermsField'
import { fourEyesNoticeKey, fourEyesRefusal } from './fourEyes'
import { outcomeTone } from './machine'
import { groupErrorKey, useGroupPreflight } from '../groups'
import { DecisionMark } from './DecisionMark'
import { ReleaseBadge } from './ReleaseBadge'
import type { LimitRequestWithRefs } from './types'
import { requestScopeFilter } from './types'
import { SendForValidationModal } from './ValidationDialogs'
import { adjustmentCanBeValidated, validationKind } from './validation'
import type { NeedsValidation, ValidationState } from './validation'
import { useSubmitAdjustmentForValidation } from './validationApi'
import { useDecisionHost } from '../decisions/host'
import { useDecisionRisk } from '../risk/integrationHooks'

export function CommercialStageSection({
  request,
  validation,
  onNotice,
}: {
  request: LimitRequestWithRefs
  /** The request's pending validation step, credit or commercial (0060). */
  validation: ValidationState | null
  onNotice: (message: string) => void
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const { session, roles } = useAuth()

  const { data: limits } = useEffectiveLimits(requestScopeFilter(request))
  const { data: windowHours } = useSalesWindowHours()
  const assessments = useAssessments(request.entity_id)
  const adjust = useAdjustLimitCommercial()
  const sendForValidation = useSubmitAdjustmentForValidation()
  const [validationOpen, setValidationOpen] = useState<{ needs: NeedsValidation | null } | null>(null)

  const limit = limits?.[0] ?? null
  const { data: chain } = useDecisionChain(limit?.credit_decision_id ?? '')
  const { data: rates } = useLatestRatesFor(limit?.currency_code ?? '')

  const [amount, setAmount] = useState('')
  const [terms, setTerms] = useState('')
  const [comment, setComment] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<string | null>(null)
  const { active } = useDecisionHost()
  const [editing, setEditing] = useState(false)
  const leave = () => {
    setEditing(false)
    setAmount('')
    setTerms('')
    setComment('')
    setError(null)
  }

  const mayAdjustByRole = hasRole(roles, 'commercial_underwriter')
  const creditRow = chain?.find((d) => d.stage === 'credit') ?? null
  // Four eyes (0063): neither the requester nor the credit decider adjusts.
  const ownRefusal = fourEyesRefusal({
    userId: session?.user.id,
    requestedBy: request.requested_by,
    stream: 'commercial',
    creditDeciders: (chain ?? []).filter((d) => d.stage === 'credit').map((d) => d.decided_by),
  })
  const mayAdjust = mayAdjustByRole && ownRefusal === null
  // Prompt 31: every adjustment writes an approving decision row, which the
  // database refuses for a sanctioned company or country (0085). Only a
  // revocation, from the credit desk, stays possible.
  const { ctx: risk } = useDecisionRisk(request.entity_id)
  const coverBlocked = Boolean(risk?.cover_block)
  // The band is that of the CREDIT decision's assessment — the commercial
  // authority is looked up in the same band (migration 0020).
  const band = bandForGrade(
    assessments.data?.find((a) => a.id === limit?.based_on_assessment_id)?.rating_grade,
  )

  // Personal grants or the authority level, whichever is larger (0071).
  const { data: myAuthority } = useMyStreamAuthorityUzs('commercial', band)

  const parsedAmount = parseAmount(amount) ?? Number.NaN
  const amountValid = Number.isFinite(parsedAmount) && parsedAmount > 0
  const todayIso = new Date().toISOString().slice(0, 10)
  const nowIso = new Date().toISOString()

  const check = useMemo(
    () =>
      amountValid && limit
        ? preflight(parsedAmount, limit.currency_code, band, myAuthority ?? null, rates ?? [], todayIso)
        : null,
    [amountValid, limit, parsedAmount, band, myAuthority, rates, todayIso],
  )

  // Where the adjusted amount would leave the group. The scope being
  // superseded is netted off by the SQL preflight, not here.
  const { data: groupCheck } = useGroupPreflight({
    entityId: request.entity_id,
    amount: amountValid ? parsedAmount : null,
    currency: limit?.currency_code ?? null,
    excludeScope: request.policy_id ?? request.insurance_request_id,
  })

  // Making the limit smaller is an emergency action: it reaches the client
  // at once, skipping the sales window (tci.apply_emergency_release).
  const isReduction =
    amountValid && limit?.credit_amount !== null && limit !== null
      ? parsedAmount < Number(limit.credit_amount)
      : false

  if (!limit) return null

  // Beyond authority an increase can only go to a validator; a reduction
  // never needs one (submit_adjustment_for_validation refuses it).
  const validatable =
    amountValid && limit.credit_amount !== null && adjustmentCanBeValidated(parsedAmount, Number(limit.credit_amount))
  const changes = shareChanges(limit.approved_amount === null ? null : Number(limit.approved_amount))
  const overAuthority = !isReduction && check?.withinAuthority === false

  const handleAdjust = async () => {
    if (!amountValid) return
    setError(null)
    setResult(null)
    try {
      const outcome = await adjust.mutateAsync({
        decisionId: limit.credit_decision_id,
        amount: parsedAmount,
        paymentTermsDays: terms ? Number(terms) : null,
        comment: comment.trim() || null,
      })
      if (outcome.result === 'needs_validation') {
        // Nothing recorded: the dialog opens with this very proposal.
        setValidationOpen({ needs: outcome })
        return
      }
      setResult(
        outcome.released_immediately
          ? t('limits.commercial.adjustedImmediate')
          : t('limits.commercial.adjusted'),
      )
      leave()
    } catch (e) {
      // The group control refuses an INCREASE outright here — there is no
      // escalated state for a commercial adjustment — so it gets its own
      // message rather than the generic failure.
      setError(t(groupErrorKey(e) ?? refusalOr(e, 'limits.commercial.adjustFailed')))
    }
  }

  return (
    <Card className="flex flex-col gap-4 p-5">
      <SectionTitle actions={<ReleaseBadge facts={limit} salesWindowHours={windowHours ?? 24} nowIso={nowIso} />}>
        {t('limits.commercial.title')}
      </SectionTitle>

      {/* The chain as decided: credit → commercial. Both rows stay visible. */}
      <div className="flex flex-col gap-2 text-small">
        <div className="flex flex-wrap items-baseline gap-x-3 rounded-md border border-slate-200 px-3 py-2">
          <Badge tone="neutral">{t('limits.stages.credit')}</Badge>
          <span className="num font-semibold">
            {formatAmount(Number(limit.credit_amount), locale)} {limit.currency_code}
          </span>
          <span className="text-slate-500">
            {formatDate(limit.valid_from, locale)} — {limit.valid_until ? formatDate(limit.valid_until, locale) : t('limits.untilReview')}
          </span>
          {creditRow?.payment_terms_days != null && (
            <span className="text-slate-500">
              {t('policies.terms.days', { count: creditRow.payment_terms_days })}
            </span>
          )}
          {creditRow?.system_reason_key && (
            <span className="ml-auto">
              <DecisionMark reasonKey={creditRow.system_reason_key} />
            </span>
          )}
        </div>
        {limit.commercially_adjusted && (
          <div className="flex flex-wrap items-baseline gap-x-3 rounded-md border border-accent-600/30 bg-accent-50 px-3 py-2">
            <Badge tone="accent">{t('limits.stages.commercial')}</Badge>
            <span className="num font-semibold">
              {formatAmount(Number(limit.approved_amount), locale)} {limit.currency_code}
            </span>
            {limit.payment_terms_days != null && (
              <span className="text-slate-500">
                {t('policies.terms.days', { count: limit.payment_terms_days })}
              </span>
            )}
            <span className="ml-auto">
              <Badge tone={outcomeTone(limit.outcome)}>
                {t(`limits.outcomes.${limit.outcome}`)}
              </Badge>
            </span>
          </div>
        )}
      </div>

      {mayAdjustByRole && ownRefusal !== null ? (
        <p className="rounded-md border border-warn-500/30 bg-warn-50 px-4 py-3 text-small text-slate-800" role="note">
          {t(fourEyesNoticeKey(ownRefusal, 'commercial'))}
        </p>
      ) : !mayAdjust ? (
        <p className="text-small text-slate-500">{t('limits.commercial.readOnly')}</p>
      ) : coverBlocked ? (
        <p className="rounded-md border border-neg-500/30 bg-neg-50 px-4 py-3 text-small text-slate-800" role="note">
          {t('risk.decision.adjustBlocked')}
        </p>
      ) : validation ? (
        // adjust_limit_commercial refuses while anything on this request is on
        // validation; the line at the top of the page says with whom.
        <p className="text-small text-slate-500">{t(`limits.validation.adjustLocked.${validation.stream}`)}</p>
      ) : (
        <>
          {result && !editing && (
            <p className="text-small text-pos-500" role="status">
              {result}
            </p>
          )}
          <div>
            <Button variant="secondary" disabled={active !== null} onClick={() => setEditing(true)}>
              {t('limits.commercial.action')}
            </Button>
          </div>
          <Modal
            open={editing}
            beside
            icon={<SlidersHorizontal />}
            title={t('limits.commercial.action')}
            description={request.legal_entities?.name}
            unsaved={amount !== '' || terms !== '' || comment !== ''}
            onClose={leave}
            status={
              <>
            {/* A disabled button says why. */}
            {!adjust.isPending && !amountValid && (
              <span className="text-small text-slate-500">{t('limits.commercial.enterAmount')}</span>
            )}
            {!adjust.isPending && overAuthority && (
              <span className="text-small text-slate-500">{t('limits.commercial.overAuthority')}</span>
            )}
              </>
            }
            footer={
              <>
                <Button variant="secondary" onClick={leave}>
                  {t('common.cancel')}
                </Button>
            {overAuthority ? (
              // Beyond authority the only way on is a validator.
              <Button onClick={() => setValidationOpen({ needs: null })}>{t('limits.validation.send')}</Button>
            ) : (
              <>
                <Button
                  onClick={() => void handleAdjust()}
                  disabled={!amountValid}
                  loading={adjust.isPending}
                  variant={isReduction ? 'danger' : 'primary'}
                >
                  {amountValid
                    ? t('limits.commercial.doSet', { amount: `${formatAmount(parsedAmount, locale)} ${limit.currency_code}` })
                    : t('limits.commercial.action')}
                </Button>
                {/* A second opinion on an increase; a reduction works at once. */}
                {!isReduction && (
                  <Button variant="secondary" disabled={!validatable} onClick={() => setValidationOpen({ needs: null })}>
                    {t('limits.validation.send')}
                  </Button>
                )}
              </>
            )}
              </>
            }
          >
          <p className="text-small text-slate-500">{t('limits.commercial.scopeHint')}</p>
          <div className="grid gap-5 sm:grid-cols-2">
            {/* No placeholders: a grey «250,000» in the box read as a value
                already entered. What stands today is said under the box. */}
            <FieldGroup
              label={t('limits.commercial.newAmount')}
              hint={
                limit.approved_amount !== null
                  ? t('limits.commercial.currentAmount', {
                      amount: `${formatAmount(Number(limit.approved_amount), locale)} ${limit.currency_code}`,
                    })
                  : undefined
              }
            >
              <AmountInput
                value={amount}
                onChange={setAmount}
                suffix={limit.currency_code}
                aria-label={t('limits.commercial.newAmount')}
              />
              {changes.length > 0 && (
                <Chips
                  value={changes.find((c) => c.amount === parsedAmount)?.amount.toString() ?? null}
                  label={t('limits.decide.quickAmounts')}
                  options={changes.map((c) => ({
                    key: c.amount.toString(),
                    label: `${c.pct > 0 ? '+' : '−'}${Math.abs(c.pct)}%`,
                  }))}
                  onChange={setAmount}
                />
              )}
            </FieldGroup>
            <PaymentTermsField
              label={t('limits.fields.paymentTerms')}
              value={terms}
              onChange={setTerms}
              hint={
                limit.payment_terms_days != null
                  ? t('limits.commercial.currentTerms', {
                      terms: t('policies.terms.days', { count: limit.payment_terms_days }),
                    })
                  : t('limits.commercial.termsUnchanged')
              }
            />
          </div>
          <Field label={t('policies.transitionComment')}>
            <Input value={comment} onChange={(e) => setComment(e.target.value)} />
          </Field>

          {isReduction && (
            <div className="rounded-md border border-neg-500/30 bg-neg-50 px-4 py-3 text-small text-neg-500">
              {t('limits.commercial.reductionWarning')}
            </div>
          )}

          {/* The same rule as the SQL function. A reduction is never
              authority-checked (0060), and it lowers the group's exposure. */}
          {!isReduction && (check || groupCheck) && (
            <div className="flex flex-col gap-5 rounded-xl bg-slate-50 p-4 sm:p-5">
              {check && <AuthorityMeter check={check} currency={limit.currency_code} />}
              <GroupMeter preflight={groupCheck} />
              <RetentionNote
                entityId={request.entity_id}
                scopeId={request.policy_id ?? request.insurance_request_id}
                amount={amountValid ? parsedAmount : null}
                currency={limit.currency_code}
                terms={terms ? Number(terms) : limit.payment_terms_days}
              />
            </div>
          )}

          {error && (
            <p className="text-small text-neg-500" role="alert">
              {error}
            </p>
          )}

          </Modal>
        </>
      )}

      {validationOpen && amountValid && (
        <SendForValidationModal
          requestId={request.id}
          stream="commercial"
          band={validationOpen.needs?.grade_band ?? band}
          amount={parsedAmount}
          currency={limit.currency_code}
          kind={
            validationOpen.needs
              ? 'required'
              : validationKind({
                  amountUzs: check?.amountUzs ?? null,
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
            <span className="num font-semibold">
              {formatAmount(parsedAmount, locale)} {limit.currency_code}
              {terms !== '' && (
                <span className="ml-2 font-normal text-slate-500">
                  {t('policies.terms.days', { count: Number(terms) })}
                </span>
              )}
            </span>
          }
          pending={sendForValidation.isPending}
          onClose={() => setValidationOpen(null)}
          onSubmit={async (validationComment, destination) => {
            await sendForValidation.mutateAsync({
              decisionId: limit.credit_decision_id,
              amount: parsedAmount,
              paymentTermsDays: terms ? Number(terms) : null,
              comment: validationComment ?? (comment.trim() || null),
            })
            setValidationOpen(null)
            leave()
            onNotice(t('limits.validation.sent', { name: destination }))
          }}
        />
      )}
    </Card>
  )
}
