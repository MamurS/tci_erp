/**
 * The rating studio (forms 2.0): the one workspace where a person sets a
 * grade — by hand, or for the engine's rating — instead of a dialog with a
 * dozen lists.
 *
 * It is wide so that everything is in view at once, without scrolling and
 * without smaller text (owner, 2026-12-28). Left, the four pillars two by two:
 * the figures the pillar is judged on, the scale itself to press, and the
 * standard reason beside a comment — always in place, so a press moves
 * nothing. Right, what comes of it: the weighted grade, the final one and
 * its adjustment, the justification, and who puts it in force. The footer
 * names what is still missing. The rules are scorecard.ts's and the
 * database's (0078–0079), unchanged.
 */

import { useState } from 'react'
import type { ReactNode } from 'react'
import { Building2, Gauge, Minus, Plus, Scale, TrendingUp, WalletCards } from 'lucide-react'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'

import {
  Button,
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
import { todayIso } from '../../../components/ui/dateEntry'
import {
  EM_DASH,
  formatAmount,
  formatCompact,
  formatDate,
  formatPercent,
  formatRatio,
  formatSignedPercent,
} from '../../../lib/format'
import { gradeCodes, isGradeCode } from '../../../lib/gradeCatalogue'
import { gradeNumber, gradePlace, numberRange, numberText } from '../../../lib/gradeScore'
import type { GradeBand } from '../../../lib/gradeScale'
import { refusalOr } from '../../../lib/optimistic'
import { levelName } from '../../limits/levelName'
import { DraftBar } from '../../decisions/DraftBar'
import { reasoning } from '../../decisions/reasoning'
import { useBuyerRiskContext } from '../../risk/api'
import { useBuyerRecord } from '../../limits/useBuyerRecord'
import { useEntity } from '../api'
import type { StatementBundle } from '../types'
import { statementPeriodLabel } from '../types'
import { useAssessments } from './assessmentsApi'
import type { AssessmentRow } from './assessmentsApi'
import { ratingDraft } from './draft'
import { evidenceStatements, pillarEvidence } from './evidence'
import type { Evidence } from './evidence'
import { SUBMIT_ROUTES } from './proposals'
import type { SubmitRoute } from './proposals'
import { useProposalActions, useRatingSendOptions, useScorecardOf, useScorecardSettings } from './proposalsApi'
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
import { AverageLine } from './Scorecard'

const PILLAR_ICON: Record<Pillar, ReactNode> = {
  general: <Building2 />,
  balance_sheet: <Scale />,
  profit_loss: <TrendingUp />,
  payment: <WalletCards />,
}
const REASON_GROUPS = ['pos', 'neg', 'neutral'] as const
const WEIGHT_STEP = 5
/** Dossier points about the rating or the limit, not reasons for a grade. */
const RATING_ITSELF = new Set(['unrated', 'downgraded', 'upgraded', 'oldLimit', 'limitUnused', 'aboveRecommended', 'withinRecommended'])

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
  const assessments = useAssessments(entityId)
  const last = useScorecardOf(entityId, current?.id ?? null, true)
  const risk = useBuyerRiskContext(entityId)
  // The engine's latest reading of the figures, whoever set the grade since.
  const engine = kind === 'engine' ? current : (assessments.data?.find((a) => a.calculation_trace) ?? null)
  const suggestions = engineSuggestions(engine?.calculation_trace?.rating?.components, bands)
  const [drafted, setDrafted] = useState(true)
  // The figures read are the latest annual statement's, so it is the basis
  // unless another, or none, is chosen.
  const [pickedStatement, setStatementId] = useState<string | null>(null)
  const statementId = pickedStatement ?? (drafted ? (evidenceStatements(statements, null).now?.id ?? '') : '')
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
  const draft = ratingDraft(
    defaults,
    {
      evidence,
      engine: suggestions,
      previous: last.data ?? null,
      recordKnown: evidenceKnown,
      everCovered: record.decisions.some((d) => d.outcome === 'approved' || d.outcome === 'partial'),
      staleStatements: record.points.some((p) => p.key === 'staleStatements'),
      sectorGrade: risk.data?.sector_grade ?? null,
    },
    (pillar) =>
      evidence[pillar]
        .filter((e) => e.value !== null && (pillar !== 'payment' || e.value > 0))
        .map((e) => `${t(`rating.studio.facts.${e.key}`)} ${evidenceText(e, t, locale)}`)
        .join('; '),
  )
  // Until the person touches the form it follows the draft, which fills in
  // as the record, the settings and the statements arrive.
  const [touchedPillars, setPillars] = useState<PillarInput[] | null>(null)
  const pillars = touchedPillars ?? (drafted ? draft.pillars : initialPillars(defaults, {}))
  const hasDraft = Object.keys(draft.sources).length > 0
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
  // null = untouched: the draft's words, which follow the grade.
  const [typedReason, setReason] = useState<string | null>(null)
  const reason =
    typedReason ??
    (drafted && hasDraft && evidenceKnown && isGradeCode(final)
      ? reasoning(
          t,
          [
            t('decisions.draft.gradeLead', { grade: final, name: t(`rating.grades.${final}.name`) }),
            current
              ? t('decisions.draft.gradeBefore', { grade: current.rating_grade, date: formatDate(current.created_at, locale) })
              : null,
          ]
            .filter(Boolean)
            .join(' '),
          record.points.filter((p) => !RATING_ITSELF.has(p.key)),
        )
      : '')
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
  /** On hover, and for a screen reader: with the numbers the grade covers. */
  const hintOf = (code: string) => `${nameOf(code)}, ${numberRange(code)}`
  const sum = weightSum(pillars)
  const gradedCount = pillars.filter((p) => p.grade !== null).length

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

  const routeSays =
    route === 'self'
      ? t('rating.studio.routeSelf')
      : route === 'colleague'
        ? t('rating.studio.routeColleague')
        : level
          ? `${levelName(t, 'credit', level.rank, level.is_committee)}: ${names(level.members)}`
          : options.isLoading
            ? t('common.loading')
            : t('rating.proposals.errors.levelMissing')

  return (
    <Modal
      open
      size="studio"
      flush
      beside
      unsaved={touchedPillars !== null || Boolean(typedReason?.trim())}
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
        {/* One column (beside the page, a phone): what comes of it stays in
            view while the pillars are read. */}
        <div className="sticky top-0 z-raised flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6 lg:hidden">
          <GradeBadge grade={final || EM_DASH} number={final && weighted ? gradeNumber(final, null, weighted.value) : null} />
          <span className="min-w-0 flex-1">
            <WeightBar pillars={pillars} />
          </span>
        </div>
        <div className="scrollbar-thin flex min-w-0 flex-col gap-3 bg-canvas p-4 sm:px-6 sm:py-3 lg:min-h-0 lg:overflow-y-auto">
          <div className="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-center *:lg:flex-1">
          {hasDraft && (
            <DraftBar
              on={drafted}
              onToggle={() => {
                setDrafted(!drafted)
                setPillars(null)
                setFinal(null)
                setOverall(null)
                setReason(null)
              }}
            >
              {t('decisions.draft.rating', {
                sources: [...new Set(Object.values(draft.sources))].map((x) => t(`decisions.draft.sources.${x}`)).join(', '),
              })}
            </DraftBar>
          )}
          {kind === 'manual' && statements.length > 0 && (
            <label className="flex flex-wrap items-center gap-x-3 gap-y-2 text-small lg:flex-nowrap" title={t('rating.studio.statementHint')}>
              <span className="font-medium text-slate-700">{t('rating.proposals.statement')}</span>
              <span className="min-w-0 flex-1 basis-60 lg:basis-32">
                <Select value={statementId} onChange={(e) => setStatementId(e.target.value)}>
                  <option value="">{t('rating.proposals.noStatement')}</option>
                  {statements.map((s) => (
                    <option key={s.id} value={s.id}>
                      {statementPeriodLabel(s)} · {s.currency_code}
                    </option>
                  ))}
                </Select>
              </span>
            </label>
          )}
          </div>
          <div className="grid min-w-0 gap-3 lg:flex-1 lg:grid-cols-2">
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
        </div>

        <aside className="scrollbar-thin flex min-w-0 flex-col gap-4 border-t border-slate-200 bg-white p-4 sm:px-6 sm:py-3 lg:min-h-0 lg:overflow-y-auto lg:border-t-0 lg:border-l">
          <section className="flex flex-col gap-3">
            <div className="flex items-center gap-4">
              <span
                className={`flex size-16 shrink-0 flex-col items-center justify-center rounded-2xl font-display text-headline leading-none font-bold ring-1 ring-inset ${final ? gradeBadgeTone(final) : 'bg-slate-50 text-slate-500 ring-slate-200'}`}
                aria-live="polite"
                data-testid="final-grade"
              >
                {final || EM_DASH}
                {final && weighted && (
                  <span className="mt-1 text-small leading-none font-semibold tabular-nums" data-testid="final-number">
                    {numberText(gradeNumber(final, null, weighted.value) ?? gradePlace(final))}
                  </span>
                )}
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
            <div className="max-lg:hidden">
              <WeightBar pillars={pillars} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-small text-slate-600">
              <span className="flex items-center gap-2">
                {t('rating.scorecard.weighted')}
                {weighted ? (
                  <GradeBadge grade={weighted.grade} number={gradeNumber(weighted.grade, null, weighted.value)} />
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
            {weighted && <AverageLine pillars={pillars} value={weighted.value} grade={weighted.grade} locale={locale} />}
          </section>

          {weighted && (
            <FieldGroup label={t('rating.studio.adjust')}>
              <div title={t('rating.studio.adjustHint')}>
                <GradeRail
                  value={final}
                  codes={codes}
                  onChange={setFinal}
                  label={t('rating.scorecard.finalGrade')}
                  marked={weighted.grade}
                  markedLabel={t('rating.scorecard.weighted')}
                  nameOf={hintOf}
                />
              </div>
            </FieldGroup>
          )}
          {weighted && final !== weighted.grade && (
            <Field label={t('rating.studio.whyAdjusted', { weighted: weighted.grade, grade: final })}>
              <Select value={overall} onChange={(e) => setOverall(e.target.value || null)}>
                <option value="">{t('rating.studio.chooseReason')}</option>
                {allowedOverall.map((r) => (
                  <option key={r.code} value={r.code}>
                    {t(`rating.scorecard.overall.${r.code}`)}
                  </option>
                ))}
              </Select>
            </Field>
          )}

          <Field label={t('rating.scorecard.justification')}>
            <Textarea
              value={reason}
              rows={3}
              className="max-lg:min-h-36"
              placeholder={t('rating.scorecard.justificationHint')}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>

          <FieldGroup label={t('rating.studio.whoApproves')}>
            <Chips
              value={route}
              label={t('rating.studio.whoApproves')}
              options={routes.map((key) => ({ key, label: t(`rating.proposals.routes.${key}`) }))}
              onChange={(key) => setRoute(key as SubmitRoute)}
            />
            <p className={`text-caption ${routeBlocked ? 'text-danger-700' : 'text-slate-600'}`}>{routeSays}</p>
          </FieldGroup>
          {route === 'colleague' && (
            <div>
              <Select aria-label={t('rating.proposals.colleague')} value={colleague} onChange={(e) => setColleague(e.target.value)}>
                <option value="">{t('rating.proposals.anyColleague')}</option>
                {(options.data?.colleagues ?? []).map((p) => (
                  <option key={p.user_id} value={p.user_id}>
                    {p.name ?? EM_DASH}
                  </option>
                ))}
              </Select>
            </div>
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
  const step = (by: number) => onChange({ weight: Math.min(Math.max(row.weight + by, 1), 100) })

  return (
    <section
      aria-label={name}
      data-pillar={pillar}
      className="flex min-w-0 flex-col gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-card"
    >
      <header className="flex min-w-0 items-start gap-3">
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
      </header>

      {evidence.length > 0 && (
        <dl className="flex gap-x-4 gap-y-2 max-sm:flex-wrap">
          {evidence.map((e) => (
            <div key={e.key} className="flex min-w-min flex-col justify-between">
              <dt className="text-caption [overflow-wrap:normal] text-slate-500">{t(`rating.studio.facts.${e.key}`)}</dt>
              <dd
                className={`num text-left text-body font-semibold ${e.value !== null && e.value < 0 ? 'text-danger-700' : 'text-slate-800'}`}
              >
                {evidenceText(e, t, locale)}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {evidence.length === 0 && (pillar === 'balance_sheet' || pillar === 'profit_loss') && (
        <p className="text-small text-slate-500">{t('rating.studio.noStatements')}</p>
      )}

      <div className="mt-auto flex min-w-0 flex-col gap-1">
        <GradeRail
          value={row.grade}
          codes={codes}
          onChange={(grade) => onChange({ grade })}
          label={`${name} — ${t('rating.scorecard.grade')}`}
          marked={suggested}
          markedLabel={t('rating.studio.byEngine')}
          nameOf={(code) => `${nameOf(code)}, ${numberRange(code)}`}
        />
        {/* As tall with the weight in it as without: a press moves nothing. */}
        <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-3 gap-y-1 text-caption text-slate-600">
          <span>
            {graded ? nameOf(row.grade as string) : t('rating.studio.pickGrade')}
            {suggested && ` · ${t('rating.studio.engineSays', { grade: suggested })}`}
          </span>
          {graded && (
            <span className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1">
              <button
                type="button"
                className="min-h-6 font-medium text-accent-700 hover:underline"
                onClick={() => onChange({ grade: null })}
              >
                {t('rating.studio.leaveOut')}
              </button>
              <div className="flex shrink-0 items-center gap-1" role="group" title={t('rating.scorecard.weight')} aria-label={`${name} — ${t('rating.scorecard.weight')}`}>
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
            </span>
          )}
        </div>
      </div>

      <div className="grid min-w-0 gap-3 sm:grid-cols-[3fr_2fr]">
        <Select
          value={row.reason ?? ''}
          disabled={!graded}
          aria-label={`${name} — ${t('rating.studio.why')}`}
          onChange={(e) => onChange({ reason: e.target.value || null })}
        >
          <option value="">{t('rating.studio.why')}</option>
          {REASON_GROUPS.map((polarity) => (
            <optgroup key={polarity} label={t(`rating.scorecard.polarity.${polarity}`)}>
              {PILLAR_REASONS[pillar]
                .filter((r) => r.polarity === polarity)
                .map((r) => (
                  <option key={r.code} value={r.code}>
                    {t(`rating.scorecard.reasons.${pillar}.${r.code}`)}
                  </option>
                ))}
            </optgroup>
          ))}
        </Select>
        <Input
          value={row.comment}
          title={row.comment || undefined}
          disabled={!graded}
          maxLength={500}
          placeholder={t('rating.scorecard.comment')}
          aria-label={`${name} — ${t('rating.scorecard.comment')}`}
          onChange={(e) => onChange({ comment: e.target.value })}
        />
      </div>
    </section>
  )
}

function evidenceText({ value, format, currency }: Evidence, t: TFunction, locale: string): string {
  if (value === null) return EM_DASH
  if (format === 'percent') return formatPercent(value, locale)
  if (format === 'change') return formatSignedPercent(value, locale)
  if (format === 'ratio') return formatRatio(value, locale)
  if (format === 'amount') return `${formatCompact(value, locale, 1)} ${currency ?? ''}`.trim()
  if (format === 'years') return t('rating.studio.years', { count: value })
  return formatAmount(value, locale, 0)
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
