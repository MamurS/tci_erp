/**
 * The rating studio (forms 2.0): the one workspace where a person sets a
 * grade — by hand, or for the engine's rating — instead of a dialog with a
 * dozen lists.
 *
 * Left, the four pillars: the figures the pillar is judged on, the scale
 * itself to press, and, once graded, the standard reasons as chips. Right,
 * always in view, what comes of it: the weighted grade, the final one and
 * its adjustment, the justification, and who puts it in force. The footer
 * names what is still missing. The rules are scorecard.ts's and the
 * database's (0078–0079), unchanged.
 */

import { useState } from 'react'
import type { ReactNode } from 'react'
import { ArrowUpRight, Building2, Gauge, Minus, Plus, Scale, TrendingUp, UserCheck, Users, WalletCards } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import {
  Button,
  ChoiceCards,
  Chips,
  Field,
  FieldGroup,
  GradeBadge,
  GradeRail,
  gradeBadgeTone,
  gradeSolid,
  Input,
  Modal,
  Select,
  Textarea,
} from '../../../components/ui'
import type { Choice, ChipTone } from '../../../components/ui'
import { todayIso } from '../../../components/ui/dateEntry'
import {
  EM_DASH,
  formatAmount,
  formatCompact,
  formatPercent,
  formatRatio,
  formatSignedPercent,
} from '../../../lib/format'
import { gradeCodes, isGradeCode } from '../../../lib/gradeCatalogue'
import type { GradeBand } from '../../../lib/gradeScale'
import { refusalOr } from '../../../lib/optimistic'
import { levelName } from '../../limits/levelName'
import { useBuyerRecord } from '../../limits/useBuyerRecord'
import { useEntity } from '../api'
import type { StatementBundle } from '../types'
import { statementPeriodLabel } from '../types'
import type { AssessmentRow } from './assessmentsApi'
import { pillarEvidence } from './evidence'
import type { Evidence } from './evidence'
import { SUBMIT_ROUTES } from './proposals'
import type { SubmitRoute } from './proposals'
import { useProposalActions, useRatingSendOptions, useScorecardSettings } from './proposalsApi'
import {
  DEFAULT_WEIGHTS,
  engineSuggestions,
  initialPillars,
  overallReasonsFor,
  PILLAR_REASONS,
  PILLARS,
  rebalance,
  scorecardPayload,
  scorecardProblems,
  weightedGrade,
  weightSum,
} from './scorecard'
import type { Pillar, PillarInput } from './scorecard'

const PILLAR_ICON: Record<Pillar, ReactNode> = {
  general: <Building2 />,
  balance_sheet: <Scale />,
  profit_loss: <TrendingUp />,
  payment: <WalletCards />,
}
const REASON_GROUPS: { polarity: 'pos' | 'neg' | 'neutral'; tone: ChipTone; text: string }[] = [
  { polarity: 'pos', tone: 'success', text: 'text-success-700' },
  { polarity: 'neg', tone: 'danger', text: 'text-danger-700' },
  { polarity: 'neutral', tone: 'neutral', text: 'text-slate-600' },
]
const ROUTE_ICON: Record<SubmitRoute, ReactNode> = {
  self: <UserCheck />,
  colleague: <Users />,
  level: <ArrowUpRight />,
}
const WEIGHT_STEP = 5

export function RatingStudio({
  entityId,
  kind,
  current,
  statements,
  bands,
  locale,
  onClose,
}: {
  entityId: string
  kind: 'manual' | 'engine'
  current: AssessmentRow | null
  statements: StatementBundle[]
  bands: GradeBand[] | undefined
  locale: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { propose } = useProposalActions(entityId)
  const entity = useEntity(entityId)
  const record = useBuyerRecord(entityId)
  const assessmentId = kind === 'engine' ? (current?.id ?? null) : null
  const options = useRatingSendOptions(entityId, assessmentId, true)
  const settings = useScorecardSettings()
  const defaults = settings.data ?? DEFAULT_WEIGHTS
  const suggestions =
    kind === 'engine' ? engineSuggestions(current?.calculation_trace?.rating?.components, bands) : {}
  // Until the person touches the form it follows the defaults (which load
  // from the server) and the engine's suggestions.
  const [touchedPillars, setPillars] = useState<PillarInput[] | null>(null)
  const pillars = touchedPillars ?? initialPillars(defaults, suggestions)
  const weighted = weightedGrade(pillars)
  const [chosenFinal, setFinal] = useState<string | null>(null)
  const final = chosenFinal ?? weighted?.grade ?? ''
  const [chosenOverall, setOverall] = useState<string | null>(null)
  const allowedOverall = weighted && final ? overallReasonsFor(final, weighted.grade) : []
  const overall =
    chosenOverall && allowedOverall.some((r) => r.code === chosenOverall)
      ? chosenOverall
      : allowedOverall.length === 1
        ? allowedOverall[0].code
        : ''
  const [reason, setReason] = useState('')
  const [statementId, setStatementId] = useState('')
  const [route, setRoute] = useState<SubmitRoute>('colleague')
  const [colleague, setColleague] = useState('')
  const [error, setError] = useState<string | null>(null)

  const problems = scorecardProblems(pillars, final, overall)
  const missing = [
    ...problems.map((p) => t(`rating.scorecard.problems.${p}`)),
    ...(reason.trim() ? [] : [t('rating.studio.needJustification')]),
  ]
  const level = options.data?.level ?? null
  const routeBlocked = route === 'level' && options.isSuccess && level === null
  const canSubmit = missing.length === 0 && !routeBlocked
  const routes: SubmitRoute[] = options.data?.can_self === false ? ['colleague', 'level'] : [...SUBMIT_ROUTES]
  const names = (people: { name: string | null }[]) => people.map((p) => p.name ?? EM_DASH).join(', ')
  const codes = gradeCodes(bands)
  const nameOf = (code: string) => (isGradeCode(code) ? `${code} — ${t(`rating.grades.${code}.name`)}` : code)
  const sum = weightSum(pillars)
  const gradedCount = pillars.filter((p) => p.grade !== null).length

  const evidence = pillarEvidence({
    statements,
    statementId: (kind === 'engine' ? current?.statement_id : statementId) || null,
    foundedDate: entity.data?.founded_date ?? null,
    today: todayIso(),
    openOverdues: record.openOverdues.length,
    allOverdues: record.overdues.length,
    claims: record.claims.length,
    revocations: record.decisions.filter((d) => d.outcome === 'revoked').length,
  })
  const evidenceKnown = !record.loading && !record.failed

  const set = (pillar: Pillar, patch: Partial<PillarInput>) => {
    const was = pillars.find((p) => p.pillar === pillar)
    let next = pillars.map((p) => (p.pillar === pillar ? { ...p, ...patch } : p))
    // Grading a pillar or leaving it out spreads the default weights again
    // over what is graded.
    if ('grade' in patch && (patch.grade === null) !== (was?.grade === null)) {
      const w = rebalance(defaults, next.filter((p) => p.grade !== null).map((p) => p.pillar))
      next = next.map((p) => ({ ...p, weight: w[p.pillar], reason: p.grade === null ? null : p.reason }))
    }
    setPillars(next)
  }
  const spreadWeights = () => {
    const w = rebalance(defaults, pillars.filter((p) => p.grade !== null).map((p) => p.pillar))
    setPillars(pillars.map((p) => ({ ...p, weight: w[p.pillar] })))
  }

  const submit = async () => {
    if (!canSubmit) return
    setError(null)
    try {
      await propose.mutateAsync({
        scorecard: scorecardPayload(pillars, final, overall),
        reason: reason.trim(),
        assessmentId,
        statementId: kind === 'manual' && statementId ? statementId : null,
        route,
        colleague: route === 'colleague' && colleague ? colleague : null,
      })
      onClose()
    } catch (failure) {
      setError(t(refusalOr(failure, 'rating.proposals.failed')))
    }
  }

  const routeChoices: Choice<SubmitRoute>[] = routes.map((key) => ({
    key,
    title: t(`rating.proposals.routes.${key}`),
    icon: ROUTE_ICON[key],
    description:
      key === 'self'
        ? t('rating.studio.routeSelf')
        : key === 'colleague'
          ? t('rating.studio.routeColleague')
          : level
            ? `${levelName(t, 'credit', level.rank, level.is_committee)}: ${names(level.members)}`
            : options.isLoading
              ? t('common.loading')
              : t('rating.proposals.errors.levelMissing'),
  }))

  return (
    <Modal
      open
      size="studio"
      flush
      unsaved={touchedPillars !== null || reason.trim() !== ''}
      icon={<Gauge />}
      title={kind === 'manual' ? t('rating.proposals.manualTitle') : t('rating.proposals.engineTitle')}
      description={entity.data?.name ?? EM_DASH}
      onClose={onClose}
      status={
        error ? (
          <span className="font-medium text-danger-700" role="alert">
            {error}
          </span>
        ) : missing.length > 0 ? (
          <span>
            <span className="font-semibold text-slate-800">{t('rating.scorecard.toSend')}</span> {missing.join(' · ')}
          </span>
        ) : null
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button loading={propose.isPending} disabled={!canSubmit} onClick={() => void submit()}>
            {route === 'self'
              ? t('rating.proposals.submitSelf')
              : route === 'level'
                ? t('rating.proposals.submitEscalate')
                : t('rating.proposals.submitColleague')}
          </Button>
        </>
      }
    >
      <div
        className="scrollbar-thin min-h-0 flex-1 overflow-y-auto lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,calc(24rem*var(--ui-text,1)))] lg:overflow-hidden"
        data-testid="rating-scorecard"
      >
        <div className="scrollbar-thin flex min-w-0 flex-col gap-4 bg-canvas p-4 sm:p-6 lg:min-h-0 lg:overflow-y-auto">
          {kind === 'manual' && statements.length > 0 && (
            <Field label={t('rating.proposals.statement')} hint={t('rating.studio.statementHint')}>
              <Select value={statementId} onChange={(e) => setStatementId(e.target.value)}>
                <option value="">{t('rating.proposals.noStatement')}</option>
                {statements.map((s) => (
                  <option key={s.id} value={s.id}>
                    {statementPeriodLabel(s)} · {s.currency_code}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {PILLARS.map((pillar) => (
            <PillarCard
              key={pillar}
              row={pillars.find((p) => p.pillar === pillar) as PillarInput}
              evidence={pillar === 'payment' && !evidenceKnown ? [] : evidence[pillar]}
              suggested={suggestions[pillar] ?? null}
              codes={codes}
              nameOf={nameOf}
              locale={locale}
              onChange={(patch) => set(pillar, patch)}
            />
          ))}
        </div>

        <aside className="scrollbar-thin flex min-w-0 flex-col gap-6 border-t border-slate-200 bg-white p-4 sm:p-6 lg:min-h-0 lg:overflow-y-auto lg:border-t-0 lg:border-l">
          <section className="flex flex-col gap-4">
            <div className="flex items-center gap-4">
              <span
                className={`flex size-20 shrink-0 items-center justify-center rounded-2xl font-display text-headline font-bold ring-1 ring-inset ${final ? gradeBadgeTone(final) : 'bg-slate-50 text-slate-500 ring-slate-200'}`}
                aria-live="polite"
                data-testid="final-grade"
              >
                {final || EM_DASH}
              </span>
              <div className="min-w-0">
                <p className="text-small text-slate-500">{t('rating.scorecard.finalGrade')}</p>
                <p className="text-lead font-semibold text-slate-800">
                  {isGradeCode(final) ? t(`rating.grades.${final}.name`) : t('rating.studio.noGrade')}
                </p>
                <p className="text-small text-slate-600">
                  {isGradeCode(final) ? t(`rating.grades.${final}.risk`) : t('rating.studio.noGradeHint')}
                </p>
              </div>
            </div>
            <WeightBar pillars={pillars} />
            <div className="flex flex-wrap items-center justify-between gap-2 text-small text-slate-600">
              <span className="flex items-center gap-2">
                {t('rating.scorecard.weighted')}
                {weighted ? (
                  <>
                    <GradeBadge grade={weighted.grade} />
                    <span className="num text-slate-500">{formatRatio(weighted.value, locale)}</span>
                  </>
                ) : (
                  EM_DASH
                )}
              </span>
              {gradedCount > 0 && sum !== 100 && (
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-danger-700">{t('rating.studio.weightsNow', { sum })}</span>
                  <Button size="sm" variant="secondary" onClick={spreadWeights}>
                    {t('rating.studio.fixWeights')}
                  </Button>
                </span>
              )}
            </div>
          </section>

          {weighted && (
            <FieldGroup label={t('rating.studio.adjust')} hint={t('rating.studio.adjustHint')}>
              <GradeRail
                value={final}
                codes={codes}
                onChange={setFinal}
                label={t('rating.scorecard.finalGrade')}
                marked={weighted.grade}
                markedLabel={t('rating.scorecard.weighted')}
                nameOf={nameOf}
              />
            </FieldGroup>
          )}
          {weighted && final !== weighted.grade && (
            <FieldGroup
              label={t('rating.studio.whyAdjusted', { weighted: weighted.grade, grade: final })}
            >
              <Chips
                value={overall || null}
                label={t('rating.scorecard.overallReason')}
                options={allowedOverall.map((r) => ({
                  key: r.code,
                  label: t(`rating.scorecard.overall.${r.code}`),
                }))}
                onChange={setOverall}
              />
            </FieldGroup>
          )}

          <Field label={t('rating.scorecard.justification')} hint={t('rating.scorecard.justificationHint')}>
            <Textarea value={reason} rows={4} onChange={(e) => setReason(e.target.value)} />
          </Field>

          <FieldGroup label={t('rating.studio.whoApproves')}>
            <ChoiceCards
              columns={1}
              value={route}
              options={routeChoices}
              label={t('rating.studio.whoApproves')}
              onChange={setRoute}
            />
          </FieldGroup>
          {route === 'colleague' && (
            <Field label={t('rating.proposals.colleague')}>
              <Select value={colleague} onChange={(e) => setColleague(e.target.value)}>
                <option value="">{t('rating.proposals.anyColleague')}</option>
                {(options.data?.colleagues ?? []).map((p) => (
                  <option key={p.user_id} value={p.user_id}>
                    {p.name ?? EM_DASH}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </aside>
      </div>
    </Modal>
  )
}

/** One pillar: what it is judged on, its grade, and why. */
function PillarCard({
  row,
  evidence,
  suggested,
  codes,
  nameOf,
  locale,
  onChange,
}: {
  row: PillarInput
  evidence: Evidence[]
  suggested: string | null
  codes: readonly string[]
  nameOf: (code: string) => string
  locale: string
  onChange: (patch: Partial<PillarInput>) => void
}) {
  const { t } = useTranslation()
  const { pillar } = row
  const graded = row.grade !== null
  const name = t(`rating.scorecard.pillars.${pillar}.name`)
  const [commenting, setCommenting] = useState(row.comment !== '')
  const step = (by: number) => onChange({ weight: Math.min(Math.max(row.weight + by, 1), 100) })

  return (
    <section
      aria-label={name}
      data-pillar={pillar}
      className="flex min-w-0 flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-card sm:p-5"
    >
      <header className="flex min-w-0 flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-1 basis-60 items-start gap-3">
          <span
            aria-hidden
            className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent-50 text-accent-700 [&_svg]:size-5"
          >
            {PILLAR_ICON[pillar]}
          </span>
          <div className="min-w-0">
            <h3 className="text-body font-semibold text-slate-800">{name}</h3>
            <p className="text-caption text-slate-600">{t(`rating.scorecard.pillars.${pillar}.hint`)}</p>
          </div>
        </div>
        {graded && (
          <div className="flex items-center gap-1" role="group" aria-label={`${name} — ${t('rating.scorecard.weight')}`}>
            <span className="mr-1 text-caption text-slate-600">{t('rating.scorecard.weight')}</span>
            <Button size="sm" variant="secondary" className="w-8 px-0!" aria-label={t('rating.studio.less')} disabled={row.weight <= 1} onClick={() => step(-WEIGHT_STEP)}>
              <Minus />
            </Button>
            <span className="relative w-20">
              <Input
                inputMode="numeric"
                value={String(row.weight)}
                aria-label={`${name} — ${t('rating.scorecard.weight')}, %`}
                className="num h-8! pr-7 text-right"
                onChange={(e) => {
                  const n = Number.parseInt(e.target.value.replace(/\D/g, ''), 10)
                  onChange({ weight: Number.isFinite(n) ? Math.min(n, 100) : 0 })
                }}
              />
              <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-small text-slate-500">%</span>
            </span>
            <Button size="sm" variant="secondary" className="w-8 px-0!" aria-label={t('rating.studio.more')} disabled={row.weight >= 100} onClick={() => step(WEIGHT_STEP)}>
              <Plus />
            </Button>
          </div>
        )}
      </header>

      {evidence.length > 0 && (
        <dl className="flex flex-wrap gap-x-8 gap-y-2">
          {evidence.map((e) => (
            <div key={e.key} className="min-w-0">
              <dt className="text-caption text-slate-500">{t(`rating.studio.facts.${e.key}`)}</dt>
              <dd
                className={`num text-left text-body font-semibold ${e.value !== null && e.value < 0 ? 'text-danger-700' : 'text-slate-800'}`}
              >
                <EvidenceValue fact={e} locale={locale} />
              </dd>
            </div>
          ))}
        </dl>
      )}
      {evidence.length === 0 && (pillar === 'balance_sheet' || pillar === 'profit_loss') && (
        <p className="text-small text-slate-500">{t('rating.studio.noStatements')}</p>
      )}

      <div className="flex min-w-0 flex-col gap-2">
        <GradeRail
          value={row.grade}
          codes={codes}
          onChange={(grade) => onChange({ grade })}
          label={`${name} — ${t('rating.scorecard.grade')}`}
          marked={suggested}
          markedLabel={t('rating.studio.byEngine')}
          nameOf={nameOf}
        />
        <div className="flex min-h-6 flex-wrap items-center justify-between gap-x-4 gap-y-1 text-caption text-slate-600">
          <span>
            {graded ? nameOf(row.grade as string) : t('rating.studio.pickGrade')}
            {suggested && ` · ${t('rating.studio.engineSays', { grade: suggested })}`}
          </span>
          {graded && (
            <button
              type="button"
              className="min-h-6 font-medium text-accent-700 hover:underline"
              onClick={() => onChange({ grade: null })}
            >
              {t('rating.studio.leaveOut')}
            </button>
          )}
        </div>
      </div>

      {graded && (
        <div className="flex min-w-0 flex-col gap-3 border-t border-slate-100 pt-4">
          <p className="text-small font-medium text-slate-700">{t('rating.studio.why')}</p>
          {REASON_GROUPS.map((group) => {
            const options = PILLAR_REASONS[pillar].filter((r) => r.polarity === group.polarity)
            if (options.length === 0) return null
            const title = t(`rating.scorecard.polarity.${group.polarity}`)
            return (
              <div key={group.polarity} className="flex min-w-0 flex-col gap-2 sm:flex-row sm:gap-4">
                <span className={`w-32 shrink-0 text-caption font-semibold sm:pt-2 ${group.text}`}>{title}</span>
                <Chips
                  name={`reason-${pillar}`}
                  label={`${name} — ${title}`}
                  value={row.reason}
                  options={options.map((r) => ({
                    key: r.code,
                    label: t(`rating.scorecard.reasons.${pillar}.${r.code}`),
                    tone: group.tone,
                  }))}
                  onChange={(code) => onChange({ reason: code })}
                />
              </div>
            )
          })}
          {commenting ? (
            <Input
              value={row.comment}
              maxLength={500}
              placeholder={t('rating.scorecard.commentPlaceholder')}
              aria-label={`${name} — ${t('rating.scorecard.comment')}`}
              onChange={(e) => onChange({ comment: e.target.value })}
            />
          ) : (
            <Button variant="ghost" size="sm" className="self-start" onClick={() => setCommenting(true)}>
              <Plus />
              {t('rating.scorecard.comment')}
            </Button>
          )}
        </div>
      )}
    </section>
  )
}

function EvidenceValue({ fact, locale }: { fact: Evidence; locale: string }) {
  const { t } = useTranslation()
  const { value, format } = fact
  if (value === null) return <>{EM_DASH}</>
  if (format === 'percent') return <>{formatPercent(value, locale)}</>
  if (format === 'change') return <>{formatSignedPercent(value, locale)}</>
  if (format === 'ratio') return <>{formatRatio(value, locale)}</>
  if (format === 'amount') return <>{`${formatCompact(value, locale, 1)} ${fact.currency ?? ''}`}</>
  if (format === 'years') return <>{t('rating.studio.years', { count: value })}</>
  return <>{formatAmount(value, locale, 0)}</>
}

/** The graded pillars side by side, each as wide as its weight and in its
 * grade's colour: how the weighted grade comes about, at a glance. */
function WeightBar({ pillars }: { pillars: readonly PillarInput[] }) {
  const { t } = useTranslation()
  const graded = pillars.filter((p) => p.grade !== null && p.weight > 0)
  return (
    <div className="flex h-8 gap-1 overflow-hidden rounded-lg bg-slate-100" data-weight-bar>
      {graded.map((p) => (
        <span
          key={p.pillar}
          title={`${t(`rating.scorecard.pillars.${p.pillar}.name`)}: ${p.grade} · ${p.weight} %`}
          className="flex min-w-0 flex-col justify-end overflow-hidden bg-slate-50 text-center"
          style={{ flexGrow: p.weight, flexBasis: 0 }}
        >
          <span className="truncate text-caption font-semibold text-slate-800">
            {p.grade} · {p.weight}%
          </span>
          <span aria-hidden className={`h-1.5 w-full ${gradeSolid(p.grade as string)}`} />
        </span>
      ))}
    </div>
  )
}
