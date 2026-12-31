/**
 * The credit decision (forms 2.0): what is decided, for how much, until when
 * and on what conditions — each answered by a press, every figure still open
 * to typing — with the authority and the group limit measured live under it
 * and a bar at the bottom that says what the button will do.
 *
 * It stands beside the request's page and opens with the system's draft
 * (draft.ts), which is only a filled-in form.
 *
 * Since 0060 a decision beyond the decider's authority is not recorded: it
 * goes up the authority levels («Отправить на валидацию»). The authority
 * preflight is authority.ts's mirror of the SQL rule; the database decides.
 */

import { useMemo, useState } from 'react'
import { BadgeCheck, CircleSlash2, PieChart, Plus, ShieldCheck, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import {
  AmountInput,
  Badge,
  Button,
  ChoiceCards,
  Chips,
  DateInput,
  Field,
  FieldGroup,
  GradeBadge,
  Input,
  Modal,
  Select,
  Textarea,
} from '../../components/ui'
import type { Choice } from '../../components/ui'
import { amountToPlain, parseAmount } from '../../components/ui/amount'
import { formatAmount, formatDate } from '../../lib/format'
import { refusalOr } from '../../lib/optimistic'
import { bandForGrade } from '../../lib/roles'
import { DraftBar } from '../decisions/DraftBar'
import { reasoning } from '../decisions/reasoning'
import { useAssessments } from '../entities/rating/assessmentsApi'
import { useGroupPreflight } from '../groups'
import { outcomeBlocked, rankShort } from '../risk/integration'
import { useDecisionRisk } from '../risk/integrationHooks'
import { useDecideLimitRequest, useLatestRatesFor, useMyAuthorityUzs } from './api'
import { preflight } from './authority'
import { DecisionBar } from './DecisionBar'
import { DRAFT_VALIDITY_MONTHS } from './draft'
import { useLimitDraft } from './useLimitDraft'
import { CONDITION_TEMPLATES, quickAmounts, VALIDITY_MONTHS, validityEnd, validityPreset } from './decisionForm'
import { AuthorityMeter, GroupMeter } from './DecisionMeters'
import { RetentionNote } from '../reinsurance/RetentionNote'
import { outcomeTone } from './machine'
import { SuggestedLimit } from './SuggestedLimit'
import { CONDITION_TYPES } from './types'
import type { ConditionInput, LimitRequestWithRefs } from './types'
import { useBarFigures } from './useBarFigures'
import { validationKind } from './validation'
import type { NeedsValidation } from './validation'
import { useSubmitLimitForValidation } from './validationApi'
import { SendForValidationModal } from './ValidationDialogs'
import { gradeText, numberOf } from '../../lib/gradeScore'

type Outcome = 'approved' | 'partial' | 'declined'

export function DecisionForm({
  request,
  onNotice,
  onClose,
}: {
  request: LimitRequestWithRefs
  onNotice: (message: string) => void
  onClose: () => void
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

  const bar = useBarFigures(request)
  // null = untouched: the draft (draft.ts), which fills in as the facts
  // arrive; the underwriter corrects it, confirms it or clears it.
  const { draft, known, points } = useLimitDraft(request)
  const [drafted, setDrafted] = useState(true)
  const proposed = drafted && known ? draft.outcome : null
  const [pickedOutcome, setOutcome] = useState<Outcome | null>(null)
  const chosenOutcome = pickedOutcome ?? proposed
  const [typedAmount, setAmount] = useState<string | null>(null)
  const amount =
    typedAmount ?? (pickedOutcome === null && proposed && draft.amount !== null ? amountToPlain(draft.amount) : '')
  const [validFrom, setValidFrom] = useState(new Date().toISOString().slice(0, 10))
  const [typedUntil, setValidUntil] = useState<string | null>(null)
  const validUntil = typedUntil ?? (proposed ? validityEnd(validFrom, DRAFT_VALIDITY_MONTHS) : '')
  const [conditions, setConditions] = useState<ConditionInput[]>([])
  const [typedComment, setComment] = useState<string | null>(null)
  const why = t(`limits.draft.why.${draft.why}`)
  // The draft's words go with the draft's outcome only.
  const comment = typedComment ?? (proposed && chosenOutcome === proposed ? reasoning(t, why, points) : '')
  const touched = [pickedOutcome, typedAmount, typedUntil, typedComment].some((v) => v !== null) || conditions.length > 0
  // null = untouched: the buyer's current rating.
  const [pickedAssessment, setAssessmentId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [escalatedInfo, setEscalatedInfo] = useState<string | null>(null)

  const currency = request.currency_code
  const latest = assessments.data?.[0] ?? null
  const assessmentId = pickedAssessment ?? latest?.id ?? ''
  const [pickingAssessment, setPickingAssessment] = useState(false)
  // Prompt 31: a sanctioned company or country gets no cover — only a
  // decline remains (the database refuses the rest whatever is sent) — and
  // the cover matrix may need a higher authority rank than the decider's.
  const { ctx: risk } = useDecisionRisk(request.entity_id)
  const coverBlocked = Boolean(risk?.cover_block)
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

  const requested = Number(request.requested_amount)
  const money = (value: number) => `${formatAmount(value, locale)} ${currency}`
  const picks = quickAmounts(requested, bar.recommended, bar.currentAmount)
  const preset = validityPreset(validFrom, validUntil)
  const amountMissing = needsAmount && !amountValid
  // The button says what it does, with the figure: «Approve 80,000 USD».
  const decideLabel = !outcome
    ? t('limits.actions.decide')
    : outcome === 'declined'
      ? t('limits.decide.doDecline')
      : amountValid
        ? t(outcome === 'approved' ? 'limits.decide.doApprove' : 'limits.decide.doPartial', { amount: money(parsedAmount) })
        : t('limits.actions.decide')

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
        conditions: needsAmount ? conditions.filter((c) => c.description.trim()) : [],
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
      } else onClose()
    } catch (failure) {
      // A refusal the database makes on purpose is named; only an unknown
      // failure gets the generic decision message.
      setError(t(refusalOr(failure, 'limits.decideFailed')))
    }
  }

  const outcomes: Choice<Outcome>[] = [
    {
      key: 'approved',
      title: t('limits.outcomes.approved'),
      description: t('limits.decide.approvedNote', { amount: money(requested) }),
      icon: <BadgeCheck />,
      tone: 'success',
    },
    {
      key: 'partial',
      title: t('limits.outcomes.partial'),
      description: t('limits.decide.partialNote'),
      icon: <PieChart />,
      tone: 'warning',
    },
    {
      key: 'declined',
      title: t('limits.outcomes.declined'),
      description: t('limits.decide.declinedNote'),
      icon: <CircleSlash2 />,
      tone: 'danger',
    },
  ]

  return (
    <Modal
      open
      size="xl"
      beside
      icon={<ShieldCheck />}
      title={t('limits.decisionTitle')}
      description={`${request.legal_entities?.name ?? ''} · ${money(requested)}`}
      unsaved={touched}
      onClose={onClose}
      status={
        error ? (
          <span className="font-medium text-danger-700" role="alert">
            {error}
          </span>
        ) : !outcome ? (
          t('limits.chooseOutcome')
        ) : amountMissing ? (
          t('limits.amountRequired')
        ) : needsAmount ? (
          validUntil ? (
            t('limits.validUntil', { date: formatDate(validUntil, locale) })
          ) : (
            t('limits.untilReview')
          )
        ) : null
      }
      footer={
        // Beyond authority the decision cannot be taken here at all: the one
        // thing to do is send it for validation.
        <>
          <Button
            variant={overAuthority ? 'primary' : 'secondary'}
            onClick={() => setValidationOpen({ needs: null })}
            disabled={!outcome || amountMissing}
          >
            {t('limits.validation.send')}
          </Button>
          {!overAuthority && (
            <Button
              onClick={() => void handleDecide()}
              disabled={!outcome || amountMissing}
              loading={decide.isPending}
              variant={outcome === 'declined' ? 'danger' : 'primary'}
            >
              {decideLabel}
            </Button>
          )}
        </>
      }
    >
      {known && (
        <DraftBar
          on={drafted}
          onToggle={() => {
            setDrafted(!drafted)
            setOutcome(null)
            setAmount(null)
            setValidUntil(null)
            setComment(null)
          }}
        >
          {draft.outcome
            ? t('limits.draft.decision', {
                outcome: [t(`limits.outcomes.${draft.outcome}`), draft.amount === null ? null : money(draft.amount)]
                  .filter(Boolean)
                  .join(' · '),
                why,
              })
            : t('limits.draft.nothing', { why })}
        </DraftBar>
      )}

      <ChoiceCards
        value={outcome}
        label={t('limits.decisionTitle')}
        onChange={choose}
        options={outcomes.map((o) => ({
          ...o,
          // No cover for a sanctioned party: only the decline stays.
          disabled: outcomeBlocked(o.key, risk),
          reason: t('risk.decision.approveBlocked'),
        }))}
      />
      {coverBlocked && (
        <p className="text-small text-neg-500" role="note">
          {t('risk.decision.approveBlocked')}
        </p>
      )}

      {needsAmount && (
        <FieldGroup label={t('limits.fields.approvedAmount')}>
          <AmountInput
            value={amount}
            onChange={setAmount}
            suffix={currency}
            aria-label={t('limits.fields.approvedAmount')}
            large
          />
          {outcome === 'partial' && picks.length > 0 && (
            <Chips
              value={picks.find((q) => q.amount === parsedAmount)?.amount.toString() ?? null}
              label={t('limits.decide.quickAmounts')}
              options={picks.map((q) => ({
                key: q.amount.toString(),
                label:
                  q.key === 'share'
                    ? `${q.pct}% · ${formatAmount(q.amount, locale, 0)}`
                    : `${t(`limits.bar.${q.key}`)} · ${formatAmount(q.amount, locale, 0)}`,
              }))}
              onChange={setAmount}
            />
          )}
        </FieldGroup>
      )}

      {/* Where this decision leaves things (Prompt 30): requested →
          deciding on one scale, then the authority and the group limit as
          meters — the same numbers the database refuses on. */}
      <div className="flex flex-col gap-5 rounded-xl bg-slate-50 p-4 sm:p-5">
        <DecisionBar
          currency={currency}
          requested={requested}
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
        <RetentionNote
          entityId={request.entity_id}
          scopeId={request.policy_id ?? request.insurance_request_id}
          amount={needsAmount && amountValid ? parsedAmount : null}
          currency={currency}
          terms={request.requested_payment_terms_days}
        />
        {/* The rating the decision rests on sets the band, so the authority. */}
        <div className="flex flex-col gap-2 border-t border-slate-200 pt-4 text-small text-slate-700">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="text-slate-600">{t('limits.fields.basedOnAssessment')}</span>
            {chosenAssessment ? (
              <>
                <GradeBadge grade={chosenAssessment.rating_grade} number={numberOf(chosenAssessment)} />
                <span className="num text-slate-600">{formatDate(chosenAssessment.created_at, locale)}</span>
                <span className="text-slate-600">
                  {t('report.calculatedLimit')}:{' '}
                  <SuggestedLimit
                    amount={chosenAssessment.suggested_limit}
                    from={chosenAssessment.limit_currency}
                    to={currency}
                    className="font-semibold text-slate-800"
                  />
                </span>
              </>
            ) : (
              <span className="font-medium">{t('limits.bands.unrated')}</span>
            )}
            {(assessments.data?.length ?? 0) > 0 && !pickingAssessment && (
              <button
                type="button"
                className="min-h-6 font-medium text-accent-700 hover:underline"
                onClick={() => setPickingAssessment(true)}
              >
                {t('limits.decide.otherRating')}
              </button>
            )}
          </div>
          {pickingAssessment && (
            <Field hint={t('limits.assessmentHint')}>
              <Select
                value={assessmentId}
                aria-label={t('limits.fields.basedOnAssessment')}
                onChange={(e) => setAssessmentId(e.target.value)}
              >
                <option value="">{t('common.notSelected')}</option>
                {(assessments.data ?? []).map((a) => (
                  <option key={a.id} value={a.id}>
                    {formatDate(a.created_at, locale)} · {gradeText(a.rating_grade, numberOf(a))} ·{' '}
                    {a.suggested_limit === null
                      ? t('rating.proposals.manual')
                      : `${formatAmount(Number(a.suggested_limit), locale)} ${a.limit_currency ?? ''}`}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </div>
      </div>

      {needsAmount && (
        <FieldGroup label={t('limits.decide.validity')}>
          <Chips
            value={preset === null ? null : String(preset)}
            label={t('limits.decide.validity')}
            options={VALIDITY_MONTHS.map((n) => ({
              key: String(n),
              label: n === 0 ? t('limits.decide.untilReview') : t('limits.decide.months', { count: n }),
            }))}
            onChange={(key) => setValidUntil(validityEnd(validFrom, Number(key)))}
          />
          <div className="mt-1 grid gap-4 sm:grid-cols-2">
            <Field label={t('limits.fields.validFrom')}>
              <DateInput
                value={validFrom}
                onChange={(next) => {
                  // A term chosen as «6 months» stays six months.
                  if (preset) setValidUntil(validityEnd(next, preset))
                  setValidFrom(next)
                }}
              />
            </Field>
            <Field label={t('limits.fields.validUntil')} hint={t('limits.validUntilHint')}>
              <DateInput value={validUntil} onChange={setValidUntil} min={validFrom || undefined} />
            </Field>
          </div>
        </FieldGroup>
      )}

      {needsAmount && <Conditions conditions={conditions} onChange={setConditions} />}

      {outcome && (
        <Field label={t('policies.transitionComment')}>
          <Textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={5} />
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
              conditions: needsAmount ? conditions.filter((c) => c.description.trim()) : [],
              // One comment travels with the proposal: the note to the
              // level, else the decision's own comment.
              comment: validationComment ?? (comment.trim() || null),
              assessmentId: assessmentId || null,
            })
            setValidationOpen(null)
            onNotice(t('limits.validation.sent', { name: destination }))
            onClose()
          }}
        />
      )}
    </Modal>
  )
}

/** Conditions of the cover: the standard ones added by a press and then
 * worded as needed, or one of one's own. Shared with «Задать лимит». */
export function Conditions({
  conditions,
  onChange,
}: {
  conditions: ConditionInput[]
  onChange: (next: ConditionInput[]) => void
}) {
  const { t } = useTranslation()
  const update = (index: number, patch: Partial<ConditionInput>) =>
    onChange(conditions.map((c, i) => (i === index ? { ...c, ...patch } : c)))
  const left = CONDITION_TEMPLATES.map((c) => ({ ...c, text: t(`limits.decide.templates.${c.key}`) })).filter(
    (c) => !conditions.some((held) => held.description === c.text),
  )

  return (
    <FieldGroup label={t('limits.fields.conditions')} hint={conditions.length === 0 ? t('limits.noConditions') : undefined}>
      {conditions.map((c, index) => (
        <div
          key={index}
          className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)_auto]"
        >
          <Select
            className="col-start-1 sm:col-auto"
            value={c.condition_type}
            aria-label={t('limits.fields.conditions')}
            onChange={(e) => update(index, { condition_type: e.target.value as ConditionInput['condition_type'] })}
          >
            {CONDITION_TYPES.map((type) => (
              <option key={type} value={type}>
                {t(`limits.conditionTypes.${type}`)}
              </option>
            ))}
          </Select>
          <Input
            className="col-start-1 sm:col-auto"
            value={c.description}
            aria-label={t('limits.conditionPlaceholder')}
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
      <div className="flex flex-wrap gap-2">
        {left.map((c) => (
          <button
            key={c.key}
            type="button"
            onClick={() => onChange([...conditions, { condition_type: c.type, description: c.text }])}
            className="inline-flex min-h-8 max-w-full items-center gap-1 rounded-full border border-dashed border-slate-400 bg-white px-3 py-1 text-left text-small text-slate-700 transition-colors hover:border-accent-600 hover:text-accent-700 [&_svg]:size-3.5 [&_svg]:shrink-0"
          >
            <Plus />
            {c.text}
          </button>
        ))}
        <Button
          variant="ghost"
          size="sm"
          onClick={() => onChange([...conditions, { condition_type: 'other', description: '' }])}
        >
          <Plus />
          {t('limits.addCondition')}
        </Button>
      </div>
    </FieldGroup>
  )
}
