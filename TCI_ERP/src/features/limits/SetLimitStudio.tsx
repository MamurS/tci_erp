/**
 * «Задать лимит» (0134): the credit underwriter picks the policy and sets,
 * changes or revokes this buyer's limit on it, with nobody having asked. The
 * decision is the ordinary one — same authority, cover rules, group limit,
 * commercial stage and history; a policy with an open request leads to it.
 */

import { ArrowRight, ShieldCheck } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import {
  AmountInput,
  Badge,
  Button,
  Callout,
  Chips,
  Combobox,
  DateInput,
  Field,
  FieldGroup,
  GradeBadge,
  Modal,
  Skeleton,
  Textarea,
} from '../../components/ui'
import { amountToPlain, parseAmount } from '../../components/ui/amount'
import { EM_DASH, formatAmount, formatDate } from '../../lib/format'
import { refusalOr } from '../../lib/optimistic'
import { bandForGrade } from '../../lib/roles'
import { useBuyerDebts } from '../debt/api'
import { DraftBar } from '../decisions/DraftBar'
import { reasoning } from '../decisions/reasoning'
import { limitMethodOutdated } from '../entities/rating/limitFacts'
import { useEntity } from '../entities/api'
import { useAssessments } from '../entities/rating/assessmentsApi'
import { useGroupPreflight } from '../groups'
import { usePolicies } from '../policies/api'
import type { PolicyWithRefs } from '../policies/types'
import { RetentionNote } from '../reinsurance/RetentionNote'
import { rankShort } from '../risk/integration'
import { BuyerRiskNotices } from '../risk/integrationDecision'
import { useDecisionRisk } from '../risk/integrationHooks'
import {
  useBuyerDecisions,
  useEffectiveLimits,
  useLatestRatesFor,
  useLimitRequests,
  useMyAuthorityUzs,
  useRevokeEffectiveLimit,
  useSetBuyerLimit,
} from './api'
import { preflight } from './authority'
import { BuyerDossier } from './BuyerDossier'
import { DecisionBar } from './DecisionBar'
import { Conditions } from './DecisionForm'
import { VALIDITY_MONTHS, validityEnd, validityPreset } from './decisionForm'
import { AuthorityMeter, GroupMeter } from './DecisionMeters'
import { DRAFT_VALIDITY_MONTHS, limitDraft } from './draft'
import { statusTone } from './machine'
import { PaymentTermsField } from './PaymentTermsField'
import { limitChips, limitMove, standings } from './setLimit'
import type { PolicyStanding } from './setLimit'
import type { ConditionInput, LimitRequestWithRefs } from './types'
import { useBuyerRecord } from './useBuyerRecord'
import { useSuggestedInCurrency } from './useSuggestedInCurrency'
import { validationKind } from './validation'
import type { NeedsValidation } from './validation'
import { SendForValidationModal } from './ValidationDialogs'
import { numberOf } from '../../lib/gradeScore'

type Standing = PolicyStanding<PolicyWithRefs, LimitRequestWithRefs>

/** Policies shown as rows to press; with more, the rest are searched for. */
const ROWS = 4

export interface SetLimitStudioProps {
  entityId: string
  /** Opened from one policy's row: that policy is chosen already. */
  policyId?: string
  onClose: () => void
  onDone: () => void
}

export function SetLimitStudio({ entityId, policyId, onClose, onDone }: SetLimitStudioProps) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const entity = useEntity(entityId)
  const policies = usePolicies()
  const limits = useEffectiveLimits({ entityId })
  const requests = useLimitRequests()
  const assessments = useAssessments(entityId)
  const decisions = useBuyerDecisions(entityId)
  const [picked, setPicked] = useState<string | null>(policyId ?? null)

  const rows = useMemo(
    () => standings(entityId, policies.data ?? [], limits.data ?? [], requests.data ?? []),
    [entityId, policies.data, limits.data, requests.data],
  )
  const loading = [policies, limits, requests, assessments, decisions].some((q) => q.isLoading)
  const failed = [policies, limits, requests, assessments, decisions].some((q) => q.isError)
  // One policy: there is nothing to choose.
  const chosen = rows.find((r) => r.policy.id === (picked ?? (rows.length === 1 ? rows[0].policy.id : null))) ?? null

  const picker = (
    <PolicyPicker rows={rows} chosen={chosen} onPick={setPicked} />
  )
  if (!loading && !failed && chosen && !chosen.open) {
    return (
      <LimitForm
        // Another policy is another limit: the form starts again.
        key={chosen.policy.id}
        entityId={entityId}
        name={entity.data?.name ?? EM_DASH}
        standing={chosen}
        // A change starts from what is agreed today: nothing falls away unseen.
        held={(decisions.data ?? []).find((d) => d.id === chosen.limit?.credit_decision_id)?.decision_conditions ?? []}
        heldTerms={
          chosen.limit?.payment_terms_days ??
          requests.data?.find((r) => r.id === chosen.limit?.request_id)?.requested_payment_terms_days ??
          null
        }
        picker={picker}
        latest={assessments.data?.[0] ?? null}
        onClose={onClose}
        onDone={onDone}
      />
    )
  }
  return (
    <Modal
      open
      size="studio"
      flush
      beside
      icon={<ShieldCheck />}
      title={t('limits.set.title')}
      description={entity.data?.name ?? EM_DASH}
      onClose={onClose}
      footer={
        <Button variant="secondary" onClick={onClose}>
          {t('common.cancel')}
        </Button>
      }
    >
      <div className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto bg-canvas p-4 sm:p-6">
        {loading ? (
          <Skeleton className="h-24" />
        ) : failed ? (
          <Callout tone="neg" title={t('common.loadFailed')} />
        ) : rows.length === 0 ? (
          <Callout tone="info" title={t('limits.set.noPolicies')}>
            {t('limits.set.noPoliciesHint')}
          </Callout>
        ) : (
          picker
        )}
        {chosen?.open && (
          <Callout tone="info" title={t('limits.set.openRequest')}>
            <p>
              {t('limits.set.openRequestNote', {
                amount: `${formatAmount(Number(chosen.open.requested_amount), locale, 0)} ${chosen.open.currency_code}`,
              })}
            </p>
            <Link to={`/limits/${chosen.open.id}`} className="mt-2 inline-flex items-center gap-1 font-semibold text-accent-700 hover:underline">
              {t('limits.set.toRequest')}
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </Callout>
        )}
      </div>
    </Modal>
  )
}

/** The policies: where something stands already as rows, the rest by search. */
function PolicyPicker({
  rows,
  chosen,
  onPick,
}: {
  rows: readonly Standing[]
  chosen: Standing | null
  onPick: (id: string | null) => void
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const all = rows.length <= ROWS
  const shown = all ? rows : rows.filter((r) => r.limit || r.open || r.refused).slice(0, ROWS)
  const searched = chosen !== null && !shown.includes(chosen)
  return (
    <FieldGroup label={t('limits.set.policy')} column>
      <div role="radiogroup" aria-label={t('limits.set.policy')} className="grid gap-2 sm:grid-cols-[repeat(auto-fill,minmax(min(100%,calc(17rem*var(--ui-text,1))),1fr))]">
        {[...shown, ...(searched ? [chosen] : [])].map((r) => {
          const on = r === chosen
          return (
            <button
              key={r.policy.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onPick(r.policy.id)}
              className={`flex min-w-0 flex-col gap-1 rounded-xl border bg-white px-4 py-3 text-left transition-colors ${
                on ? 'border-accent-600 ring-1 ring-accent-600' : 'border-slate-200 hover:border-accent-300'
              }`}
            >
              <span className="text-body font-semibold break-words text-slate-800">{r.policy.legal_entities?.name ?? EM_DASH}</span>
              <span className="text-small text-slate-600">{r.policy.policy_number}</span>
              <span className="text-small text-slate-700">
                {r.open ? (
                  <Badge tone={statusTone(r.open.status)}>{t(`limits.statuses.${r.open.status}`)}</Badge>
                ) : r.limit ? (
                  <span className="num font-semibold">
                    {formatAmount(Number(r.limit.approved_amount), locale, 0)} {r.limit.currency_code}
                  </span>
                ) : r.refused ? (
                  <Badge tone="neg">{t(`limits.outcomes.${r.refused.outcome}`)}</Badge>
                ) : (
                  t('limits.set.noLimit')
                )}
              </span>
            </button>
          )
        })}
      </div>
      {!all && (
        <Combobox
          value={null}
          onChange={(id) => id && onPick(id)}
          options={rows.map((r) => ({
            id: r.policy.id,
            label: `${r.policy.legal_entities?.name ?? EM_DASH} · ${r.policy.policy_number}`,
          }))}
          placeholder={t('limits.set.otherPolicy')}
          aria-label={t('limits.set.otherPolicy')}
          openOnFocus
        />
      )}
    </FieldGroup>
  )
}

function LimitForm({
  entityId,
  name,
  standing,
  held,
  heldTerms,
  picker,
  latest,
  onClose,
  onDone,
}: {
  entityId: string
  name: string
  standing: Standing
  /** Conditions and payment terms of the limit in force. */
  held: readonly ConditionInput[]
  heldTerms: number | null
  picker: ReactNode
  latest: NonNullable<ReturnType<typeof useAssessments>['data']>[number] | null
  onClose: () => void
  onDone: () => void
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const { policy, limit } = standing
  const { data: debts } = useBuyerDebts(entityId)
  const owed = debts?.find((d) => d.policy_id === policy.id)?.outstanding ?? null
  const currency = policy.currency_code
  const save = useSetBuyerLimit()
  const revoke = useRevokeEffectiveLimit()
  const current = limit && limit.currency_code === currency ? Number(limit.approved_amount) : null
  const today = new Date().toISOString().slice(0, 10)

  const band = bandForGrade(latest?.rating_grade)
  const { ctx: risk } = useDecisionRisk(entityId)
  const recommended = useSuggestedInCurrency(latest?.suggested_limit ?? null, latest?.limit_currency ?? null, currency)
  const record = useBuyerRecord(entityId, { requested: null, recommended: recommended.value })
  const known = !record.loading && !record.failed
  const draft = limitDraft({
    requested: null,
    recommended: recommended.value,
    outdated: latest?.suggested_limit != null && limitMethodOutdated(latest.engine_version),
    blocked: Boolean(risk?.cover_block),
    openOverdues: record.openOverdues.length,
    openClaims: record.openClaims.length,
  })
  // null = untouched: the draft, which fills in as the facts arrive; without
  // one, what is agreed today.
  const [drafted, setDrafted] = useState(true)
  const proposes = drafted && known && draft.amount !== null
  const [typedAmount, setAmount] = useState<string | null>(null)
  const amount =
    typedAmount ?? (proposes ? amountToPlain(draft.amount as number) : current === null ? '' : amountToPlain(current))
  const [terms, setTerms] = useState(String(heldTerms ?? policy.max_payment_terms_days ?? ''))
  const [validFrom, setValidFrom] = useState(today)
  const [typedUntil, setValidUntil] = useState<string | null>(null)
  const validUntil = typedUntil ?? (proposes ? validityEnd(validFrom, DRAFT_VALIDITY_MONTHS) : (limit?.valid_until ?? ''))
  const [conditions, setConditions] = useState<ConditionInput[]>(
    held.map(({ condition_type, description }) => ({ condition_type, description })),
  )
  const [typedReason, setReason] = useState<string | null>(null)
  const why = t(`limits.draft.why.${draft.why}`)
  const reason = typedReason ?? (drafted && known ? reasoning(t, why, record.points) : '')
  const [touched, setTouched] = useState(false)
  const [revoking, setRevoking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [stopped, setStopped] = useState<{ text: string; to: string; link: string } | null>(null)
  const [validation, setValidation] = useState<{ needs: NeedsValidation | null } | null>(null)
  const edit = <T,>(set: (value: T) => void) => (value: T) => {
    setTouched(true)
    setStopped(null)
    set(value)
  }

  const parsed = parseAmount(amount)
  const valid = parsed !== null && parsed > 0
  const { data: authority } = useMyAuthorityUzs(band)
  const { data: rates } = useLatestRatesFor(currency)
  const { data: group } = useGroupPreflight({ entityId, amount: valid ? parsed : null, currency, excludeScope: policy.id })
  const check = valid ? preflight(parsed, currency, band, authority ?? null, rates ?? [], today) : null
  const rankRequired = rankShort(risk)
  const blocked = Boolean(risk?.cover_block)
  const over = check !== null && (check.withinAuthority === false || rankRequired)
  const move = valid ? limitMove(current, parsed) : null
  const money = (value: number) => `${formatAmount(value, locale, Number.isInteger(value) ? 0 : 2)} ${currency}`
  const maxTerms = policy.max_payment_terms_days ?? null
  const parsedTerms = parseAmount(terms)
  const termsOver = parsedTerms !== null && maxTerms !== null && parsedTerms > maxTerms
  const preset = validityPreset(validFrom, validUntil)

  const missing = [
    ...(valid ? [] : [t('limits.set.need.amount')]),
    ...(termsOver ? [t('limits.set.need.terms', { days: maxTerms })] : []),
    ...(reason.trim() ? [] : [t('limits.set.need.reason')]),
  ]

  const send = async (validate: boolean, comment?: string | null) => {
    if (!valid) return
    setError(null)
    setStopped(null)
    const answer = await save.mutateAsync({
      policyId: policy.id,
      entityId,
      amount: parsed,
      reason: comment ?? reason.trim(),
      paymentTermsDays: parsedTerms,
      validFrom,
      validUntil: validUntil || null,
      conditions: conditions.filter((c) => c.description.trim()),
      assessmentId: latest?.id ?? null,
      validate,
    })
    if (answer.result === 'decided' || answer.result === 'on_validation') return onDone()
    setValidation(null)
    if (answer.result === 'needs_validation') setValidation({ needs: answer })
    else if (answer.result === 'open_request')
      setStopped({ text: t('limits.set.openRequest'), to: `/limits/${answer.request_id}`, link: t('limits.set.toRequest') })
    else if (answer.result === 'sanctions_pending')
      setStopped({ text: t('limits.set.sanctionsPending'), to: `/entities/${entityId}?tab=sanctions`, link: t('limits.set.toSanctions') })
    else
      setStopped({
        text: t('groups.escalatedResult', {
          after: formatAmount(Number(answer.group.exposure_after_uzs), locale),
          limit: formatAmount(Number(answer.group.group_limit_uzs ?? 0), locale),
        }),
        to: `/entities/${entityId}?tab=limits`,
        link: t('entities.tabs.limits'),
      })
  }
  const act = async (work: Promise<unknown>) => {
    try {
      await work
    } catch (failure) {
      setError(t(refusalOr(failure, 'limits.decideFailed')))
    }
  }

  return (
    <Modal
      open
      size="studio"
      flush
      beside
      unsaved={touched}
      icon={<ShieldCheck />}
      title={t('limits.set.title')}
      description={name}
      onClose={onClose}
      status={
        error ? (
          <span className="font-medium text-danger-700" role="alert">
            {error}
          </span>
        ) : stopped ? (
          <span role="status" className="text-warning-700">
            {stopped.text}{' '}
            <Link to={stopped.to} onClick={onClose} className="font-semibold text-accent-700 hover:underline">
              {stopped.link}
            </Link>
          </span>
        ) : missing.length > 0 ? (
          <span>
            <span className="font-semibold text-slate-800">{t('limits.set.missing')}</span> {missing.join(' · ')}
          </span>
        ) : null
      }
      footer={
        <>
          {limit && (
            <Button variant="dangerOutline" onClick={() => setRevoking(true)}>
              {t('limits.actions.revoke')}
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          {/* Beyond authority the one thing to do is send it on. */}
          {over ? (
            <Button disabled={missing.length > 0 || blocked} onClick={() => setValidation({ needs: null })}>
              {t('limits.validation.send')}
            </Button>
          ) : (
            <Button disabled={missing.length > 0 || blocked} loading={save.isPending} onClick={() => void act(send(false))}>
              {move && valid ? t(`limits.set.do.${move}`, { amount: money(parsed) }) : t('entities.actions.setLimit')}
            </Button>
          )}
        </>
      }
    >
      <div
        className="scrollbar-thin min-h-0 flex-1 overflow-y-auto lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,calc(27rem*var(--ui-text,1)))] lg:overflow-hidden"
        data-set-limit
      >
        <div className="scrollbar-thin flex min-w-0 flex-col gap-5 bg-canvas p-4 sm:p-6 lg:min-h-0 lg:overflow-y-auto">
          {picker}
          {known && (
            <DraftBar
              on={drafted}
              onToggle={() => {
                setDrafted(!drafted)
                setAmount(null)
                setValidUntil(null)
                setReason(null)
                setTouched(false)
              }}
            >
              {draft.outcome === 'declined'
                ? t(limit ? 'limits.draft.revoke' : 'limits.draft.decline', { why })
                : draft.amount === null
                  ? t('limits.draft.nothing', { why })
                  : t('limits.draft.set', { amount: money(draft.amount), why })}
            </DraftBar>
          )}
          <BuyerRiskNotices entityId={entityId} showRank />

          <div className="grid gap-5 xl:grid-cols-2">
            <FieldGroup label={t('limits.set.amount')} column>
              <AmountInput value={amount} onChange={edit(setAmount)} suffix={currency} aria-label={t('limits.set.amount')} large />
              <Chips
                value={null}
                label={t('limits.decide.quickAmounts')}
                options={limitChips(current, recommended.value).map((c) => ({
                  key: String(c.amount),
                  label: `${c.pct === undefined ? t('limits.bar.recommended') : `${c.pct > 0 ? '+' : '−'}${Math.abs(c.pct)}%`} · ${formatAmount(c.amount, locale, 0)}`,
                }))}
                onChange={edit(setAmount)}
              />
              <p className="text-small text-slate-600">
                {current === null
                  ? t('limits.set.noLimit')
                  : `${t('limits.bar.current')}: ${money(current)}, ${
                      limit?.valid_until ? t('limits.validUntil', { date: formatDate(limit.valid_until, locale) }) : t('limits.untilReview')
                    }`}
              </p>
            </FieldGroup>
            <PaymentTermsField
              label={t('limits.fields.paymentTerms')}
              value={terms}
              onChange={edit(setTerms)}
              max={maxTerms}
              hint={maxTerms === null ? undefined : t('limits.set.termsHint', { days: maxTerms })}
            />
          </div>

          <FieldGroup label={t('limits.decide.validity')} column>
            <Chips
              value={preset === null ? null : String(preset)}
              label={t('limits.decide.validity')}
              options={VALIDITY_MONTHS.map((n) => ({
                key: String(n),
                label: n === 0 ? t('limits.decide.untilReview') : t('limits.decide.months', { count: n }),
              }))}
              onChange={(key) => edit(setValidUntil)(validityEnd(validFrom, Number(key)))}
            />
            <div className="mt-1 grid gap-4 sm:grid-cols-2">
              <Field label={t('limits.fields.validFrom')}>
                <DateInput
                  value={validFrom}
                  onChange={(next) => {
                    if (preset) setValidUntil(validityEnd(next, preset))
                    edit(setValidFrom)(next)
                  }}
                />
              </Field>
              <Field label={t('limits.fields.validUntil')}>
                <DateInput value={validUntil} onChange={edit(setValidUntil)} min={validFrom || undefined} />
              </Field>
            </div>
          </FieldGroup>

          <Conditions conditions={conditions} onChange={edit(setConditions)} />
          <Field label={t('limits.set.reason')} hint={t('limits.set.reasonHint')}>
            <Textarea rows={5} value={reason} onChange={(e) => edit(setReason)(e.target.value)} />
          </Field>
        </div>

        <aside className="scrollbar-thin flex min-w-0 flex-col gap-5 border-t border-slate-200 bg-white p-4 sm:p-6 lg:min-h-0 lg:overflow-y-auto lg:border-t-0 lg:border-l">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-small text-slate-600">
            <span className="font-semibold text-slate-800">{t('limits.fields.grade')}</span>
            {latest ? (
              <>
                <GradeBadge grade={latest.rating_grade} number={numberOf(latest)} />
                <span className="num">{formatDate(latest.created_at, locale)}</span>
              </>
            ) : (
              <span>{t('limits.bands.unrated')}</span>
            )}
          </div>
          <DecisionBar
            currency={currency}
            requested={null}
            recommended={recommended.value}
            current={current}
            owed={owed}
            decision={{ amount: valid ? parsed : null, outcome: 'approved', live: true }}
          />
          {check && <AuthorityMeter check={check} currency={currency} />}
          <GroupMeter preflight={group} />
          <RetentionNote
            entityId={entityId}
            scopeId={policy.id}
            amount={valid ? parsed : null}
            currency={currency}
            terms={parsedTerms}
          />
          {/* Beside the page the dossier is the page itself. */}
          <div className="max-lg:hidden">
            <BuyerDossier request={{ entity_id: entityId, currency_code: currency, requested_amount: valid ? parsed : null }} />
          </div>
        </aside>
      </div>

      {validation && valid && (
        <SendForValidationModal
          requestId={null}
          stream="credit"
          band={validation.needs?.grade_band ?? band}
          amount={parsed}
          currency={currency}
          kind={validation.needs || rankRequired ? 'required' : validationKind({ amountUzs: check?.amountUzs ?? null, authorityUzs: check?.authorityUzs ?? null })}
          figures={
            validation.needs
              ? { amountUzs: Number(validation.needs.amount_uzs), authorityUzs: Number(validation.needs.authority_uzs) }
              : null
          }
          proposal={<span className="num font-semibold">{money(parsed)}</span>}
          pending={save.isPending}
          onClose={() => setValidation(null)}
          onSubmit={(comment) => send(true, comment ?? reason.trim())}
        />
      )}
      {revoking && (
        <RevokeLimitModal
          name={name}
          policy={policy.policy_number}
          pending={revoke.isPending}
          onClose={() => setRevoking(false)}
          onSubmit={async (comment) => {
            await revoke.mutateAsync({ policyId: policy.id, entityId, comment })
            onDone()
          }}
        />
      )}
    </Modal>
  )
}

function RevokeLimitModal({
  name,
  policy,
  pending,
  onClose,
  onSubmit,
}: {
  name: string
  policy: string
  pending: boolean
  onClose: () => void
  onSubmit: (comment: string) => Promise<void>
}) {
  const { t } = useTranslation()
  const [comment, setComment] = useState('')
  const [error, setError] = useState<string | null>(null)
  return (
    <Modal
      open
      tone="danger"
      title={t('limits.set.revokeTitle')}
      description={`${name} · ${policy}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="danger"
            loading={pending}
            disabled={!comment.trim()}
            onClick={() => void onSubmit(comment.trim()).catch((failure: unknown) => setError(t(refusalOr(failure, 'limits.decideFailed'))))}
          >
            {t('limits.actions.revoke')}
          </Button>
        </>
      }
    >
      <p className="text-body text-slate-700">{t('limits.set.revokeNote')}</p>
      <Field label={t('limits.set.reason')}>
        <Textarea rows={3} value={comment} onChange={(e) => setComment(e.target.value)} />
      </Field>
      {error && <Callout tone="neg" title={error} />}
    </Modal>
  )
}
