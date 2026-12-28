/** The portal's home: how things stand, what waits on the policyholder, the
 * four things they come here to do, and what the insurer is working on. The
 * policies themselves are a page of their own. */

import { AlarmClock, ArrowRight, CheckCircle2, ChevronRight, ClipboardList, FileWarning, ShieldCheck } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import { Badge, Callout, Card, HeroBand, KpiCard, SectionTitle, Spinner, StatusTimeline } from '../../components/ui'
import { todayIso } from '../../components/ui/dateEntry'
import { EM_DASH, formatAmount, formatDate } from '../../lib/format'
import { dayPart } from '../../pages/dashboard'
import { useMyBuyerDebts } from '../debt/api'
import { reportsDue } from '../debt/model'
import { useMyEndorsements } from '../policies/endorsements/api'
import {
  useClientDeclarations,
  useClientInstalments,
  useClientPremium,
  useMyClaimable,
  useMyClaims,
  useMyEntity,
  useMyLimitRequests,
  useMyLimits,
  useMyPolicies,
  useMySubmissions,
} from './api'
import { AnswerBy } from './AnswerBy'
import { awaitsAnswer, TIMELINE_STEPS, timelineStep, waitsOnYou } from './timelines'
import type { TimelineKind } from './timelines'
import { useStatements } from '../receivables/api'
import { portalTodos } from './todo'

const NEXT_STEPS: readonly { key: string; path: string; icon: LucideIcon }[] = [
  { key: 'limits', path: '/portal/limits', icon: ShieldCheck },
  { key: 'declarations', path: '/portal/declarations', icon: ClipboardList },
  { key: 'overdues', path: '/portal/overdues', icon: AlarmClock },
  { key: 'claims', path: '/portal/claims', icon: FileWarning },
]

export function PortalHomePage() {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const { data: policies, isLoading, isError } = useMyPolicies()
  const { data: entity } = useMyEntity()
  const { data: limits } = useMyLimits()
  const { data: premiums } = useClientPremium()

  if (isLoading) return <Spinner label={t('common.loading')} />

  const active = (policies ?? []).filter((p) => p.status === 'active')
  const nextExpiry = active.map((p) => p.expiry_date).sort()[0] ?? null
  const inForce = (limits ?? []).filter((l) => l.outcome === 'approved' || l.outcome === 'partial').length
  // The nearest payment of any policy, with its own currency: sums of several
  // currencies are never added up.
  const due = (premiums ?? []).filter((p) => p.next_due_date && Number(p.instalments_outstanding) > 0)
    .sort((a, b) => String(a.next_due_date).localeCompare(String(b.next_due_date)))[0]

  return (
    <div className="flex flex-col gap-8">
      <HeroBand
        bleed="portal"
        eyebrow={t(`dashboard.greeting.${dayPart(new Date())}`)}
        title={entity?.name ?? t('portal.nav.home')}
      >
        <KpiCard
          tone="inverse"
          to="/portal/policies"
          label={t('portal.hero.inForce')}
          value={formatAmount(active.length, locale)}
          meta={t('portal.hero.inForceMeta', { count: (policies ?? []).length })}
        />
        <KpiCard
          tone="inverse"
          to="/portal/limits"
          label={t('portal.hero.limits')}
          value={limits ? formatAmount(inForce, locale) : EM_DASH}
          meta={t('portal.hero.limitsMeta')}
        />
        <KpiCard
          tone="inverse"
          to="/portal/premium"
          label={t('portal.hero.premium')}
          value={due ? `${formatAmount(Number(due.instalments_outstanding), locale)} ${due.currency_code}` : EM_DASH}
          meta={due?.next_due_date ? t(Number(due.instalments_overdue) > 0 ? 'portal.hero.premiumLate' : 'portal.hero.premiumMeta', { date: formatDate(due.next_due_date, locale) }) : t('portal.hero.premiumNone')}
        />
        <KpiCard
          tone="inverse"
          to="/portal/policies"
          label={t('portal.hero.nextExpiry')}
          value={nextExpiry ? formatDate(nextExpiry, locale) : EM_DASH}
          meta={nextExpiry ? t('portal.hero.nextExpiryMeta') : t('portal.hero.noActive')}
        />
      </HeroBand>

      {isError && <Callout tone="neg" title={t('portal.loadFailed')} />}
      <YourTurn />
      {active.length > 0 && <NextSteps />}
      <InProgress />
    </div>
  )
}

/** What waits on the policyholder, the most urgent first. */
function YourTurn() {
  const { t, i18n } = useTranslation()
  const submissions = useMySubmissions()
  const claims = useMyClaims()
  const claimable = useMyClaimable()
  const endorsements = useMyEndorsements()
  const declarations = useClientDeclarations()
  const instalments = useClientInstalments()
  const premiums = useClientPremium()
  const statements = useStatements(true)
  const debts = useMyBuyerDebts()
  const queries = [submissions, claims, claimable, endorsements, declarations, instalments, premiums, statements, debts]
  if (queries.some((q) => q.isLoading)) return <div aria-hidden className="h-28 animate-pulse rounded-lg bg-white/70" />
  const todos = portalTodos(
    {
      submissions: submissions.data ?? [],
      claims: claims.data ?? [],
      claimable: claimable.data ?? [],
      endorsements: endorsements.data ?? [],
      declarations: declarations.data ?? [],
      instalments: instalments.data ?? [],
      premiums: premiums.data ?? [],
      statements: statements.data ?? [],
      debtsDue: reportsDue(debts.data ?? [], todayIso()),
    },
    new Date(),
  )
  if (todos.length === 0) {
    // «Nothing» is said only when every answer arrived.
    if (queries.some((q) => q.isError)) return null
    return (
      <p className="flex items-center gap-3 rounded-lg bg-white px-5 py-4 text-body text-slate-700 shadow-card" data-todos="0">
        <CheckCircle2 className="size-5 shrink-0 text-success-600" aria-hidden />
        {t('portal.todo.none')}
      </p>
    )
  }
  return (
    <Card className="p-6" data-todos={todos.length}>
      <SectionTitle className="mb-2">{t('portal.todo.title')}</SectionTitle>
      <ul className="flex flex-col divide-y divide-slate-100">
        {todos.map((todo) => (
          <li key={todo.id}>
            <Link to={todo.to} className="group -mx-3 flex items-center gap-4 rounded-md px-3 py-4 hover:bg-accent-50">
              <span aria-hidden className={`size-2.5 shrink-0 rounded-full ${todo.late ? 'bg-danger-400' : 'bg-accent-400'}`} />
              <span className="min-w-0 flex-1">
                <span className="block text-lead font-semibold text-slate-800">
                  {t(`portal.todo.${todo.kind}.title`, {
                    ...todo.params,
                    amount: todo.amount === undefined ? '' : `${formatAmount(todo.amount, i18n.language)} ${todo.currency ?? ''}`.trim(),
                  })}
                </span>
                <span className={`block text-small ${todo.late ? 'text-danger-700' : 'text-slate-600'}`}>
                  {t(`portal.todo.${todo.kind}.hint`, { ...todo.params, date: todo.date ? formatDate(todo.date, i18n.language) : EM_DASH })}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2 text-body font-semibold text-accent-700">
                <span className="phone:sr-only">{t(`portal.todo.${todo.kind}.action`)}</span>
                <ArrowRight className="size-4" aria-hidden />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  )
}

/** The four things a policyholder does; all of them need a policy in force. */
function NextSteps() {
  const { t } = useTranslation()
  return (
    <section>
      <SectionTitle className="mb-3">{t('portal.policies.next.title')}</SectionTitle>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {NEXT_STEPS.map(({ key, path, icon: Icon }) => (
          <li key={key}>
            <Link
              to={path}
              className="flex h-full items-start gap-4 rounded-lg bg-white p-5 shadow-card transition-shadow hover:shadow-raised"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-accent-50 text-accent-700">
                <Icon className="size-5" strokeWidth={1.75} aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="block text-body font-semibold text-slate-800">{t(`portal.policies.next.${key}.title`)}</span>
                <span className="mt-1 block text-small text-slate-600">{t(`portal.policies.next.${key}.hint`)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

interface Followed {
  id: string
  kind: TimelineKind
  title: string
  sub: string
  status: string
  answerBy?: string | null
  to: string
}

/** What the policyholder is waiting on, each with a simple status timeline
 * (Prompt 30): open limit requests, submissions and offers, and claims. Shown
 * only when something is open; what waits on THEM is marked and listed first. */
function InProgress() {
  const { t } = useTranslation()
  const { data: requests } = useMyLimitRequests()
  const { data: submissions } = useMySubmissions()
  const { data: claims } = useMyClaims()
  const items: Followed[] = [
    ...(submissions ?? []).map((s) => ({
      id: `s-${s.id}`,
      kind: 'submission' as const,
      title: s.request_number,
      sub: t('portal.timeline.kinds.submission'),
      status: s.status,
      to: '/portal/submissions',
    })),
    ...(requests ?? []).map((r) => ({
      id: `l-${r.id}`,
      kind: 'limit' as const,
      title: r.buyer_name ?? r.proposed_name ?? EM_DASH,
      sub: t('portal.timeline.kinds.limit', { policy: r.policy_number }),
      status: awaitsAnswer(r) ? 'answering' : r.status,
      answerBy: r.answer_by,
      to: '/portal/limits',
    })),
    ...(claims ?? []).map((c) => ({
      id: `c-${c.id}`,
      kind: 'claim' as const,
      title: c.buyer_name,
      sub: t('portal.timeline.kinds.claim', { number: c.claim_number }),
      status: c.status,
      to: '/portal/claims',
    })),
  ]
    .filter((item) => timelineStep(item.kind, item.status) !== null)
    .sort((a, b) => Number(waitsOnYou(b.kind, b.status)) - Number(waitsOnYou(a.kind, a.status)))
  if (items.length === 0) return null
  return (
    <Card className="p-6">
      <SectionTitle className="mb-4">{t('portal.timeline.title')}</SectionTitle>
      <ul className="flex flex-col divide-y divide-slate-100">
        {items.map((item) => {
          const step = timelineStep(item.kind, item.status) ?? 0
          const mine = waitsOnYou(item.kind, item.status)
          return (
            <li
              key={item.id}
              className="grid items-center gap-x-8 gap-y-3 py-4 first:pt-0 last:pb-0 xl:grid-cols-[minmax(0,calc(16rem*var(--ui-text,1)))_minmax(0,1fr)_auto]"
            >
              <div className="min-w-0">
                <p className="text-body font-semibold text-slate-800">{item.title}</p>
                <p className="text-small text-slate-500">{item.sub}</p>
                {item.kind === 'limit' && <AnswerBy status={item.status} answerBy={item.answerBy} />}
                {mine && (
                  <Badge tone="warn" size="sm">
                    {t('portal.timeline.yourTurn')}
                  </Badge>
                )}
              </div>
              <StatusTimeline
                label={t(`portal.timeline.kinds.${item.kind}Label`)}
                steps={TIMELINE_STEPS[item.kind].map((key) => t(`portal.timeline.${item.kind}.${key}`))}
                current={step}
                attention={mine}
              />
              <Link
                to={item.to}
                className="inline-flex items-center gap-1 text-small font-semibold text-accent-700 hover:underline"
              >
                {t('portal.timeline.open')}
                <ChevronRight className="size-4" />
              </Link>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
