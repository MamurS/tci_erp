/** The dashboard's key figures for the acting role (audit 2026-12). Each set
 * runs only its own queries; a figure not loaded yet reads «—», never 0. */

import { useTranslation } from 'react-i18next'
import {
  Radar,
  AlarmClock,
  CalendarClock,
  ClipboardList,
  FileClock,
  FileQuestion,
  FileText,
  FileWarning,
  Gauge,
  Hourglass,
  KeyRound,
  Lock,
  ShieldAlert,
  Stamp,
  UserRoundSearch,
  Users,
  Scale,
  Wallet,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import { useAuth } from '../auth/AuthContext'
import { KpiCard } from '../components/ui'
import { useAdminUsers } from '../features/admin/api'
import { useSecurityAlerts, useUserSecurity } from '../features/admin/securityApi'
import { useClaims } from '../features/claims'
import { isOpen as claimIsOpen } from '../features/claims/machine'
import { useCollections } from '../features/collection/api'
import { attentionOf } from '../features/collection/model'
import { todayIso } from '../components/ui/dateEntry'
import { useDataFreshness, useEntityRequests, useBuyerProposals } from '../features/data/api'
import { useUzsRates } from '../features/declarations/api'
import { premiumAccrualUzs } from '../features/declarations/summary'
import { latestUzsRate } from '../features/limits/authority'
import { useLimitQueue, useRatingWorklist } from '../features/limits/workbench/api'
import { countByReason } from '../features/limits/workbench/model'
import { useOverdueNotifications } from '../features/overdue/api'
import { useAllPolicyPremium } from '../features/policies/premiumApi'
import { usePermits } from '../features/permits/api'
import { answerAs, isOpenPermit } from '../features/permits/model'
import { useBuyerWatchlist } from '../features/limits/signals/api'
import { awaits } from '../features/limits/signals/model'
import { useCreditPortfolio, usePolicyPortfolio } from '../features/portfolio/api'
import { useInsuranceRequests } from '../features/requests/api'
import type { UserRole } from '../lib/roles'
import { EM_DASH, formatAmount, formatCompact, formatPercent } from '../lib/format'
import { accountFigures } from './roleBoards'
import { useReferenceSources } from './useReferenceSources'
import {
  creditBookFigures,
  creditQueueFigures,
  dataFigures,
  policyBookFigures,
  submissionFigures,
} from './roleFigures'

/** The acting role's own set. */
export function RoleKpis({ roles }: { roles: readonly UserRole[] }) {
  // Joined jobs (0122): the first figures of each.
  if (roles.length > 1) {
    return (
      <>
        {roles.includes('credit_underwriter') && <CreditKpis short />}
        {roles.includes('credit_analyst') && <AnalystKpis short={roles.length > 2 ? 'one' : 'two'} />}
        {roles.includes('commercial_underwriter') && <CommercialKpis short />}
      </>
    )
  }
  switch (roles[0]) {
    case 'credit_underwriter':
      return <CreditKpis />
    case 'credit_analyst':
      return <AnalystKpis />
    case 'commercial_underwriter':
      return <CommercialKpis />
    case 'sales':
      return <SalesKpis />
    case 'claims':
      return <ClaimsKpis />
    case 'information_manager':
      return <DataKpis />
    case 'general_director':
    case 'finance_director':
      return <DirectorKpis />
    case 'admin':
      return <AdminKpis />
    default:
      return null
  }
}

function CreditKpis({ short = false }: { short?: boolean }) {
  const { t, i18n } = useTranslation()
  const queue = useLimitQueue()
  const book = useCreditPortfolio()
  const signals = useBuyerWatchlist(!short)
  const q = queue.data ? creditQueueFigures(queue.data, new Date().toISOString()) : null
  const b = book.data ? creditBookFigures(book.data) : null
  return (
    <>
      <Tile
        to="/limits?view=queue"
        icon={ClipboardList}
        k="queue"
        value={q?.waiting}
        note={q && q.uzs > 0 ? t('dashboard.role.queueSum', { amount: formatCompact(q.uzs, i18n.language, 1) }) : null}
      />
      <Tile
        to="/limits?view=queue"
        icon={Hourglass}
        k="oldest"
        value={q ? q.oldestDays : undefined}
        unit={q?.oldestDays !== null && q ? t('limits.hero.days', { count: q.oldestDays }) : undefined}
        note={q?.late ? t('dashboard.role.pastDeadline', { count: q.late }) : null}
        bad
      />
      {!short && (
        <>
          <Tile
            to="/limits?view=monitoring"
            icon={CalendarClock}
            k="reviews"
            value={b?.reviews}
            note={b?.reviewsOverdue ? t('dashboard.role.reviewsOverdue', { count: b.reviewsOverdue }) : null}
            bad
          />
          <Tile to="/limits?view=signals" icon={Radar} k="signals" value={signals.data?.filter(awaits).length} bad />
          <OverdueTile />
        </>
      )}
    </>
  )
}

function AnalystKpis({ short }: { short?: 'one' | 'two' }) {
  const work = useRatingWorklist()
  const by = work.data ? countByReason(work.data) : null
  const to = '/ratings'
  return (
    <>
      <Tile to={to} icon={Gauge} k="ratings" value={work.data?.length} />
      {short !== 'one' && <Tile to={to} icon={UserRoundSearch} k="noRating" value={by?.no_rating} />}
      {!short && <Tile to={to} icon={FileText} k="newStatement" value={by?.new_statement} />}
      {!short && <Tile to={to} icon={FileClock} k="staleRating" value={by?.stale} />}
    </>
  )
}

function CommercialKpis({ short = false }: { short?: boolean }) {
  const book = usePolicyPortfolio()
  const f = book.data ? policyBookFigures(book.data) : null
  return (
    <>
      {!short && <Tile to="/policies?view=registry" icon={FileText} k="activePolicies" value={f?.active} />}
      <Tile to="/policies?view=overview" icon={CalendarClock} k="expiring" value={f?.expiring} />
      <Tile to="/premium?view=debtors" icon={Wallet} k="premiumOverdue" value={f?.premiumOverdue} />
      {!short && <ClaimsTile />}
      {!short && <PremiumKpi />}
    </>
  )
}

function SalesKpis() {
  const { t } = useTranslation()
  const submissions = useInsuranceRequests()
  const book = usePolicyPortfolio()
  const s = submissions.data ? submissionFigures(submissions.data) : null
  const f = book.data ? policyBookFigures(book.data) : null
  return (
    <>
      <Tile
        to="/requests"
        icon={ClipboardList}
        k="submissions"
        value={s?.live}
        note={s?.withClient ? t('dashboard.role.withClient', { count: s.withClient }) : null}
      />
      <Tile to="/requests" icon={Hourglass} k="withSales" value={s?.withSales} />
      <Tile to="/policies?view=registry" icon={FileText} k="activePolicies" value={f?.active} />
      <Tile to="/policies?view=registry" icon={CalendarClock} k="expiring" value={f?.expiring} />
      <PremiumKpi />
    </>
  )
}

function DirectorKpis() {
  const { roles, session } = useAuth()
  const { data } = usePermits()
  const { data: policies } = usePolicyPortfolio()
  const open = data?.filter(isOpenPermit)
  return (
    <>
      <Tile
        to="/permits"
        icon={Stamp}
        k="permitsMine"
        value={open?.filter((p) => 'role' in (answerAs(p, roles, session?.user.id ?? null) ?? {})).length}
      />
      <Tile to="/permits" icon={Hourglass} k="permitsOpen" value={open?.length} />
      <ClaimsTile />
      <Tile
        to="/policies"
        icon={FileText}
        k="activePolicies"
        value={policies?.filter((p) => p.status === 'active').length}
      />
      <OverdueTile />
    </>
  )
}

function ClaimsKpis() {
  const { data: collections } = useCollections()
  const { data } = useClaims()
  const month = new Date()
  const start = new Date(month.getFullYear(), month.getMonth(), 1).toISOString()
  return (
    <>
      <ClaimsTile />
      <Tile
        to="/claims"
        icon={FileQuestion}
        k="claimsAwaitingInfo"
        value={data?.filter((c) => c.status === 'info_requested').length}
      />
      <Tile
        to="/claims?view=collection"
        icon={Scale}
        k="collection"
        value={collections?.filter((c) => attentionOf(c, todayIso()).length > 0).length}
      />
      <Tile
        to="/claims"
        icon={Wallet}
        k="claimsPaid"
        value={data?.filter((c) => c.status === 'paid' && c.assessed_at !== null && c.assessed_at >= start).length}
      />
      <OverdueTile />
    </>
  )
}

function DataKpis() {
  const { t } = useTranslation()
  const { session } = useAuth()
  const requests = useEntityRequests()
  const freshness = useDataFreshness()
  const proposals = useBuyerProposals()
  const f = requests.data && freshness.data ? dataFigures(requests.data, freshness.data, session?.user.id) : null
  return (
    <>
      <Tile
        to="/data?view=queue"
        icon={ClipboardList}
        k="dataRequests"
        value={f?.open}
        note={f?.mine ? t('dashboard.role.mine', { count: f.mine }) : null}
      />
      <Tile to="/data?view=queue" icon={UserRoundSearch} k="proposals" value={proposals.data?.length} />
      <Tile to="/data?view=freshness" icon={FileQuestion} k="noStatements" value={f?.noStatements} />
      <Tile to="/data?view=freshness" icon={FileClock} k="staleStatements" value={f?.stale} />
      <Tile to="/data?view=freshness" icon={FileWarning} k="missingRegistry" value={f?.registry} />
    </>
  )
}

function AdminKpis() {
  const { t } = useTranslation()
  const users = useAdminUsers()
  const security = useUserSecurity()
  const alerts = useSecurityAlerts()
  const sources = useReferenceSources()
  const f = users.data && security.data ? accountFigures(users.data, security.data) : null
  return (
    <>
      <Tile
        to="/admin?tab=users"
        icon={Users}
        k="users"
        value={f?.active}
        note={f?.noRole ? t('dashboard.role.noRole', { count: f.noRole }) : null}
        bad
      />
      <Tile to="/admin?tab=security" icon={Lock} k="locked" value={f?.locked} />
      <Tile to="/admin?tab=security" icon={KeyRound} k="adminsNoMfa" value={f?.adminsNoMfa} />
      <Tile to="/admin?tab=security" icon={ShieldAlert} k="alerts" value={alerts.data?.length} />
      <Tile
        to="/admin?tab=risk"
        icon={FileClock}
        k="sourcesOutdated"
        value={sources.data?.filter((s) => s.state !== 'current').length}
      />
    </>
  )
}

function OverdueTile() {
  const { t } = useTranslation()
  const { data } = useOverdueNotifications()
  const open = data?.filter((n) => n.status === 'open')
  const late = open?.filter((n) => n.reported_late).length
  return (
    <Tile
      to="/overdues"
      icon={AlarmClock}
      k="overdues"
      value={open?.length}
      note={late ? t('dashboard.lateSub', { count: late }) : null}
      bad
    />
  )
}

function ClaimsTile() {
  const { data } = useClaims()
  return <Tile to="/claims" icon={FileWarning} k="claims" value={data?.filter((c) => claimIsOpen(c.status)).length} />
}

function Tile({
  to,
  icon: Icon,
  k,
  value,
  unit,
  note,
  bad,
}: {
  to: string
  icon: LucideIcon
  /** dashboard.role.<k> */
  k: string
  value: number | null | undefined
  unit?: string
  note?: string | null
  bad?: boolean
}) {
  const { t, i18n } = useTranslation()
  return (
    <KpiCard
      to={to}
      icon={<Icon />}
      label={t(`dashboard.role.${k}`)}
      value={value === undefined || value === null ? EM_DASH : formatAmount(value, i18n.language, 0)}
      unit={unit}
      tone="inverse"
      meta={note ? <span className={bad ? 'font-semibold text-danger-200' : undefined}>{note}</span> : null}
    />
  )
}

/**
 * Earned premium across the book, in UZS. Each currency is converted by the
 * fx rule; a currency with no rate is left out and named in amber, and the
 * booked amounts per currency are listed on hover.
 */
function PremiumKpi() {
  const { t, i18n } = useTranslation()
  const locale = i18n.language
  const { data: policyPremium } = useAllPolicyPremium()
  const { data: fxRates, isLoading: fxLoading } = useUzsRates(policyPremium?.map((p) => p.currency_code) ?? [])
  if (!policyPremium || fxLoading)
    return (
      <KpiCard to="/declarations" icon={<ClipboardList />} tone="inverse" label={t('dashboard.premiumEarned')} value={EM_DASH} />
    )
  const today = todayIso()
  const { earnedUzs, minimumUzs, byCurrency, missingRates } = premiumAccrualUzs(policyPremium, (ccy) =>
    latestUzsRate(fxRates ?? [], ccy, today),
  )
  const converted = byCurrency.filter((row) => !missingRates.includes(row.currency))
  const nothingConverted = converted.length === 0 && byCurrency.length > 0
  const ratio = minimumUzs > 0 ? earnedUzs / minimumUzs : null
  const title = [
    t('dashboard.premiumConverted'),
    ...byCurrency.map((row) => `${formatAmount(row.earned, locale, 2)} ${row.currency}`),
  ].join('\n')

  return (
    <KpiCard
      to="/declarations"
      icon={<ClipboardList />}
      tone="inverse"
      label={t('dashboard.premiumEarned')}
      value={nothingConverted ? EM_DASH : `≈ ${formatCompact(earnedUzs, locale, 1)}`}
      unit={nothingConverted ? undefined : t('dashboard.premiumUzsUnit')}
      title={title}
      meta={
        ratio !== null
          ? t('dashboard.premiumOfMinimum', { pct: formatPercent(ratio, locale, 0) })
          : null
      }
    >
      {ratio !== null && (
        <div className="h-1.5 overflow-hidden rounded-full bg-slate-200">
          <div
            className="h-full rounded-full bg-sky-300"
            style={{ width: `${Math.min(100, ratio * 100)}%` }}
          />
        </div>
      )}
      {missingRates.length > 0 && (
        <div className="text-caption leading-snug font-medium text-warning-200">
          {t('dashboard.premiumNoRate', { currencies: missingRates.join(', ') })}
        </div>
      )}
    </KpiCard>
  )
}
