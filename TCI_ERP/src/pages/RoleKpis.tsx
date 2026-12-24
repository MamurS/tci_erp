/** The dashboard's key figures for the acting role (audit 2026-12). Each set
 * runs only its own queries; a figure not loaded yet reads «—», never 0. */

import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
  AlarmClock,
  CalendarClock,
  ClipboardList,
  FileClock,
  FileQuestion,
  FileText,
  FileWarning,
  Gauge,
  Hourglass,
  TrendingDown,
  UserRoundSearch,
  Wallet,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import { useAuth } from '../auth/AuthContext'
import { KpiCard } from '../components/ui'
import { useClaims } from '../features/claims'
import { isOpen as claimIsOpen } from '../features/claims/machine'
import { useDataFreshness, useEntityRequests, usePendingProposalCount } from '../features/data/api'
import { useLimitQueue, useRatingWorklist } from '../features/limits/workbench/api'
import { countByReason } from '../features/limits/workbench/model'
import { useOverdueNotifications } from '../features/overdue/api'
import { useCreditPortfolio, usePolicyPortfolio } from '../features/portfolio/api'
import { useInsuranceRequests } from '../features/requests/api'
import type { UserRole } from '../lib/roles'
import { EM_DASH, formatAmount, formatCompact } from '../lib/format'
import {
  creditBookFigures,
  creditQueueFigures,
  dataFigures,
  policyBookFigures,
  submissionFigures,
} from './roleFigures'

/** The acting role's own set, or null: the caller shows the general one. */
export function RoleKpis({ role, premium }: { role: UserRole | undefined; premium?: ReactNode }) {
  switch (role) {
    case 'credit_underwriter':
      return <CreditKpis />
    case 'credit_analyst':
      return <AnalystKpis />
    case 'commercial_underwriter':
      return <CommercialKpis premium={premium} />
    case 'sales':
      return <SalesKpis premium={premium} />
    case 'claims':
      return <ClaimsKpis />
    case 'information_manager':
      return <DataKpis />
    default:
      return null
  }
}

function CreditKpis() {
  const { t, i18n } = useTranslation()
  const queue = useLimitQueue()
  const book = useCreditPortfolio()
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
      <Tile
        to="/limits?view=monitoring"
        icon={CalendarClock}
        k="reviews"
        value={b?.reviews}
        note={b?.reviewsOverdue ? t('dashboard.role.reviewsOverdue', { count: b.reviewsOverdue }) : null}
        bad
      />
      <Tile to="/limits?view=monitoring" icon={TrendingDown} k="deteriorated" value={b?.deteriorated} />
      <OverdueTile />
    </>
  )
}

function AnalystKpis() {
  const work = useRatingWorklist()
  const by = work.data ? countByReason(work.data) : null
  const to = '/limits?view=ratings'
  return (
    <>
      <Tile to={to} icon={Gauge} k="ratings" value={work.data?.length} />
      <Tile to={to} icon={UserRoundSearch} k="noRating" value={by?.no_rating} />
      <Tile to={to} icon={FileText} k="newStatement" value={by?.new_statement} />
      <Tile to={to} icon={FileClock} k="staleRating" value={by?.stale} />
    </>
  )
}

function CommercialKpis({ premium }: { premium?: ReactNode }) {
  const book = usePolicyPortfolio()
  const f = book.data ? policyBookFigures(book.data) : null
  return (
    <>
      <Tile to="/policies?view=registry" icon={FileText} k="activePolicies" value={f?.active} />
      <Tile to="/policies?view=overview" icon={CalendarClock} k="expiring" value={f?.expiring} />
      <Tile to="/policies?view=payments" icon={Wallet} k="premiumOverdue" value={f?.premiumOverdue} />
      <ClaimsTile />
      {premium}
    </>
  )
}

function SalesKpis({ premium }: { premium?: ReactNode }) {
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
      {premium}
    </>
  )
}

function ClaimsKpis() {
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
  const proposals = usePendingProposalCount()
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
      <Tile to="/data?view=proposals" icon={UserRoundSearch} k="proposals" value={proposals.data?.length} />
      <Tile to="/data?view=freshness" icon={FileQuestion} k="noStatements" value={f?.noStatements} />
      <Tile to="/data?view=freshness" icon={FileClock} k="staleStatements" value={f?.stale} />
      <Tile to="/data?view=freshness" icon={FileWarning} k="missingRegistry" value={f?.registry} />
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
