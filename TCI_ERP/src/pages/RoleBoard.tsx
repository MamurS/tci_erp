/** What each role's dashboard shows under its figures (owner, 2026-12): the
 * desk's own queue first, then its Agenda and what it watches. Which rows and
 * in what order is decided in roleBoards.ts. */

import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { useAuth } from '../auth/AuthContext'
import { canAccessPath } from '../components/layout/navigation'
import { ErrorBoundary, PanelGrid } from '../components/ui'
import type { BadgeTone } from '../components/ui/badgeStyles'
import { todayIso } from '../components/ui/dateEntry'
import { useAdminUsers } from '../features/admin/api'
import { useClaims } from '../features/claims'
import { useCollections } from '../features/collection/api'
import { attentionOf, casesToWork } from '../features/collection/model'
import { itemLink } from '../features/data/worklist'
import { useDataFreshness, useEntityRequests } from '../features/data/api'
import { useDeclarations } from '../features/declarations/api'
import { useBuyerWatchlist } from '../features/limits/signals/api'
import { LEVEL_TONE, awaits } from '../features/limits/signals/model'
import { useSignalText } from '../features/limits/signals/words'
import { useGroupLimitStatus, useLimitQueue, useRatingWorklist } from '../features/limits/workbench/api'
import { groupsAtRisk, groupState, sortRatingWork } from '../features/limits/workbench/model'
import type { QueueRow } from '../features/limits/workbench/types'
import { useOpenOffers } from '../features/offers/api'
import { useOverdueNotifications } from '../features/overdue/api'
import { usePermits } from '../features/permits/api'
import { answerAs, openFirst } from '../features/permits/model'
import { useCreditPortfolio, usePolicyPortfolio } from '../features/portfolio/api'
import { num, worstLossRatios } from '../features/portfolio/aggregate'
import type { PolicyPortfolioRow } from '../features/portfolio/aggregate'
import { useInsuranceRequests } from '../features/requests/api'
import type { InsuranceRequestStatus } from '../features/requests/types'
import { useSectorGrades } from '../features/risk/api'
import { usePendingMatches } from '../features/sanctions/api'
import { useListName } from '../features/sanctions/useListName'
import { industryName } from '../features/sectors/model'
import { USER_ROLES } from '../lib/roles'
import type { UserRole } from '../lib/roles'
import { EM_DASH, formatAmount, formatCompact, formatDate, formatPercent, formatPeriod } from '../lib/format'
import { AgendaPanel } from './AgendaPanel'
import { BarsPanel, ListPanel } from './boardPanels'
import type { Line } from './boardPanels'
import { GradeMixPanel } from './GradeMixPanel'
import {
  claimStages,
  claimsToWork,
  dataRequestsToWork,
  limitsToWatch,
  limitsWaitingForData,
  offersWaiting,
  overduesLongest,
  policiesToRenew,
  premiumPastDue,
  requestDeadline,
  requestsToDecide,
  sectorReason,
  sectorsToReview,
  staleData,
  submissionStages,
  submissionsAt,
  usersByRole,
} from './roleBoards'
import { useReferenceSources } from './useReferenceSources'
import { BuyerGrade } from '../features/entities/rating/BuyerGrade'

export function RoleBoard({ roles }: { roles: readonly UserRole[] }) {
  if (roles.length > 1) return <JoinedBoard roles={roles} />
  switch (roles[0]) {
    case 'credit_underwriter':
      return (
        <Board>
          <RequestsToDecide />
          <GradeMixPanel />
          <AgendaPanel />
          <EarlySignals />
          <LimitsToWatch />
          <GroupsAtRisk />
        </Board>
      )
    case 'credit_analyst':
      return (
        <Board>
          <RatingsToWork />
          <GradeMixPanel />
          <AgendaPanel />
          <SanctionsMatches />
          <SectorsToReview />
          <EarlySignals />
        </Board>
      )
    case 'commercial_underwriter':
      return (
        <Board>
          <Submissions stages={['commercial_review']} k="commercialReview" />
          <WorstLossRatios />
          <AgendaPanel />
          <Renewals />
          <DeclarationsToWork />
          <PremiumPastDue />
        </Board>
      )
    case 'sales':
      return (
        <Board>
          <Submissions stages={['submitted', 'entity_resolution', 'sales_confirmation', 'accepted']} k="withSales" />
          <Pipeline />
          <AgendaPanel />
          <Offers />
          <Renewals />
          <PremiumPastDue />
        </Board>
      )
    case 'claims':
      return (
        <Board>
          <ClaimsToWork />
          <Collections />
          <AgendaPanel />
          <LongestOverdues />
        </Board>
      )
    case 'information_manager':
      return (
        <Board>
          <DataRequests />
          <LimitsWaitingForData />
          <AgendaPanel />
          <CompaniesToComplete />
        </Board>
      )
    case 'general_director':
    case 'finance_director':
      return (
        <Board>
          <PermitsWaiting />
          <ClaimsToWork />
          <AgendaPanel />
          <BookInShort />
        </Board>
      )
    case 'admin':
      return (
        <Board>
          <ReferenceSources />
          <UsersByRole />
          <AgendaPanel />
          <BookInShort />
        </Board>
      )
    default:
      return null
  }
}

/** Pairs of one height; a panel that fails stays the only one that does. */
/** Several underwriting jobs in one pair of hands (0122): each job's queue
 * first, then what they watch together. */
function JoinedBoard({ roles }: { roles: readonly UserRole[] }) {
  const rates = roles.includes('credit_analyst')
  const decides = roles.includes('credit_underwriter')
  const terms = roles.includes('commercial_underwriter')
  const panels: [boolean, ReactNode][] = [
    [decides, <RequestsToDecide key="decide" />],
    [rates, <RatingsToWork key="rate" />],
    [terms, <Submissions key="terms" stages={['commercial_review']} k="commercialReview" />],
    [true, <AgendaPanel key="agenda" />],
    [decides || rates, <GradeMixPanel key="mix" />],
    [decides || rates, <EarlySignals key="signals" />],
    [decides, <LimitsToWatch key="watch" />],
    [rates, <SanctionsMatches key="sanctions" />],
    [terms, <Renewals key="renewals" />],
    [rates, <SectorsToReview key="sectors" />],
    [terms, <PremiumPastDue key="premium" />],
    [decides, <GroupsAtRisk key="groups" />],
  ]
  return <Board>{panels.filter(([shown]) => shown).map(([, panel]) => panel)}</Board>
}

function Board({ children }: { children: ReactNode[] }) {
  return (
    <PanelGrid cols="lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]" gap="gap-6">
      {children.map((panel, i) => (
        <div key={i} className="grid min-w-0">
          <ErrorBoundary>{panel}</ErrorBoundary>
        </div>
      ))}
    </PanelGrid>
  )
}

/** The words, amounts and dates every panel writes the same way. */
function useWords() {
  const { t, i18n } = useTranslation()
  const locale = i18n.language
  const amount = (value: number | string | null | undefined, currency: string) => {
    const n = num(value)
    return n === null ? EM_DASH : `${formatAmount(n, locale)} ${currency}`
  }
  const join = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(' · ')
  return { t, locale, amount, join, b: (key: string, vars?: object) => t(`dashboard.board.${key}`, { ...vars }) }
}

// Credit --------------------------------------------------------------------

function RequestsToDecide() {
  const { b, amount, join, locale } = useWords()
  const query = useLimitQueue()
  const today = todayIso()
  const badge = (r: QueueRow): { label: string; tone: BadgeTone } | undefined => {
    const state = requestDeadline(r, today)
    if (state === 'overdue') return { label: b('late'), tone: 'neg' }
    if (state === 'today') return { label: b('today'), tone: 'warn' }
    return r.decide_alone ? undefined : { label: b('aboveAuthority'), tone: 'neutral' }
  }
  return (
    <ListPanel
      title={b('toDecide')}
      to="/limits?view=queue"
      query={query}
      empty={b('toDecideEmpty')}
      lines={(rows) =>
        requestsToDecide(rows).map((r) => ({
          id: r.request_id,
          to: `/limits/${r.request_id}?focus=decision`,
          title: r.buyer_name,
          meta: join(
            amount(r.requested_amount, r.currency_code),
            r.grade,
            r.decision_due_on ? b('decideBy', { date: formatDate(r.decision_due_on, locale) }) : null,
          ),
          badge: badge(r),
        }))
      }
    />
  )
}

const WATCH_TONE = { reviewOverdue: 'neg', worse: 'warn', reviewSoon: 'neutral' } as const

function LimitsToWatch() {
  const { b, amount, join, locale } = useWords()
  const query = useCreditPortfolio()
  return (
    <ListPanel
      title={b('watch')}
      to="/limits?view=monitoring"
      query={query}
      empty={b('watchEmpty')}
      lines={(rows) =>
        limitsToWatch(rows).map(({ row, reason }) => ({
          id: row.decision_id,
          to: `/limits/${row.request_id}`,
          title: row.buyer_name,
          meta: join(
            amount(row.approved_amount, row.currency_code),
            reason === 'worse'
              ? b('bandMove', { from: row.decision_band, to: row.current_band })
              : row.valid_until
                ? b('reviewOn', { date: formatDate(row.valid_until, locale) })
                : null,
          ),
          badge: { label: b(`reason.${reason}`), tone: WATCH_TONE[reason] },
        }))
      }
    />
  )
}

/** Buyers under cover that got worse and wait for an answer (0132). */
function EarlySignals() {
  const { t } = useTranslation()
  const text = useSignalText()
  const query = useBuyerWatchlist()
  return (
    <ListPanel
      title={t('agenda.taskTypes.buyer_early_warning')}
      to="/limits?view=signals"
      query={query}
      empty={t('limits.signals.empty')}
      lines={(rows) =>
        rows.filter(awaits).map((r) => ({
          id: r.entity_id,
          to: `/limits?view=signals&buyer=${r.entity_id}`,
          title: r.name,
          meta: text(r.signals.find((s) => s.new) ?? r.signals[0]),
          badge: { label: t(`limits.signals.levels.${r.level}`), tone: LEVEL_TONE[r.level] },
        }))
      }
    />
  )
}

function LongestOverdues() {
  const { b, amount, join } = useWords()
  const query = useOverdueNotifications()
  return (
    <ListPanel
      title={b('overdues')}
      to="/overdues"
      query={query}
      empty={b('overduesEmpty')}
      lines={(rows) =>
        overduesLongest(rows).map((n) => ({
          id: n.id,
          to: `/overdues/${n.id}`,
          title: n.buyer_name,
          meta: join(amount(n.overdue_amount, n.currency_code), n.policy_number, n.policyholder_name),
          badge: { label: b('daysPastDue', { count: n.days_past_due }), tone: n.days_past_due > n.max_extension_period_days ? 'neg' : 'warn' },
        }))
      }
    />
  )
}

function GroupsAtRisk() {
  const { b, locale } = useWords()
  const query = useGroupLimitStatus()
  return (
    <ListPanel
      title={b('groups')}
      to="/limits?view=groups"
      query={query}
      empty={b('groupsEmpty')}
      lines={(rows) =>
        groupsAtRisk(rows).map((g) => ({
          id: g.ultimate_parent_id,
          to: `/entities/${g.ultimate_parent_id}?tab=group`,
          title: g.ultimate_parent_name,
          meta: b('groupUse', {
            used: formatCompact(num(g.exposure_uzs) ?? 0, locale, 1),
            limit: formatCompact(num(g.limit_uzs) ?? 0, locale, 1),
          }),
          badge: {
            label: formatPercent((num(g.utilisation_pct) ?? 0) / 100, locale, 0),
            tone: groupState(g) === 'over' ? 'neg' : 'warn',
          },
        }))
      }
    />
  )
}

function RatingsToWork() {
  const { b, t, join } = useWords()
  const query = useRatingWorklist()
  return (
    <ListPanel
      title={b('ratings')}
      to="/ratings"
      query={query}
      empty={b('ratingsEmpty')}
      lines={(rows) =>
        sortRatingWork(rows).map((r) => ({
          id: r.entity_id,
          to: `/entities/${r.entity_id}?tab=rating`,
          title: r.buyer_name,
          meta: join(
            t(`limits.workbench.ratings.reasons.${r.reason}`),
            r.open_requests ? b('openRequests', { count: r.open_requests }) : null,
            r.limits_in_force ? b('limitsInForce', { count: r.limits_in_force }) : null,
          ),
          badge: r.grade ? <BuyerGrade entityId={r.entity_id} grade={r.grade} size="sm" /> : undefined,
        }))
      }
    />
  )
}

function SanctionsMatches() {
  const { b, join, locale } = useWords()
  const listName = useListName()
  const query = usePendingMatches()
  return (
    <ListPanel
      title={b('sanctions')}
      to="/sanctions?view=matches"
      query={query}
      empty={b('sanctionsEmpty')}
      lines={(rows) =>
        rows.map((m) => ({
          id: m.id,
          to: `/entities/${m.entity_id}?tab=sanctions`,
          title: m.subject_name,
          meta: join(m.matched_name, listName(m.list_key, true)),
          badge: { label: formatPercent(m.score, locale, 0), tone: 'neg' },
        }))
      }
    />
  )
}

function SectorsToReview() {
  const { b, join, locale } = useWords()
  const { session } = useAuth()
  const query = useSectorGrades()
  const me = session?.user.id
  return (
    <ListPanel
      title={b('sectors')}
      to="/sectors"
      query={query}
      empty={b('sectorsEmpty')}
      lines={(rows) =>
        sectorsToReview(rows, me).map((s) => ({
          id: s.sector_id,
          to: `/sectors/${s.sector_id}`,
          title: industryName(s, locale as 'ru' | 'en' | 'uz'),
          meta: join(
            s.analyst_id !== null && s.analyst_id === me ? b('yours') : null,
            b('buyersWithLimits', { count: s.buyers_with_limits }),
          ),
          badge: { label: b(`sector.${sectorReason(s)}`), tone: s.overdue ? 'neg' : 'warn' },
        }))
      }
    />
  )
}

// Commercial underwriting and sales -----------------------------------------

function Submissions({ stages, k }: { stages: readonly InsuranceRequestStatus[]; k: 'commercialReview' | 'withSales' }) {
  const { b, t, join, locale } = useWords()
  const query = useInsuranceRequests()
  return (
    <ListPanel
      title={b(k)}
      to="/requests"
      query={query}
      empty={b(`${k}Empty`)}
      lines={(rows) =>
        submissionsAt(rows, stages).map((r) => ({
          id: r.id,
          to: `/requests/${r.id}`,
          title: r.legal_entities?.name ?? r.request_number,
          meta: join(
            r.request_number,
            b('buyers', { count: r.insurance_request_buyers.length }),
            b('since', { date: formatDate(r.updated_at, locale) }),
          ),
          badge: stages.length > 1 ? { label: t(`requests.statuses.${r.status}`) } : undefined,
        }))
      }
    />
  )
}

function Pipeline() {
  const { b, t } = useWords()
  return (
    <BarsPanel
      title={b('pipeline')}
      to="/requests"
      query={useInsuranceRequests()}
      empty={b('pipelineEmpty')}
      bars={(rows) => submissionStages(rows).map((s) => ({ ...s, label: t(`requests.statuses.${s.key}`) }))}
    />
  )
}

function Offers() {
  const { b, t, join, locale } = useWords()
  const query = useOpenOffers()
  return (
    <ListPanel
      title={b('offers')}
      to="/requests"
      query={query}
      empty={b('offersEmpty')}
      lines={(rows) =>
        offersWaiting(rows).map((o) => ({
          id: o.id,
          to: `/requests/offers/${o.id}/edit`,
          title: o.entity_name,
          meta: join(o.offer_number, b('validUntil', { date: formatDate(o.valid_until, locale) })),
          badge: {
            label: t(`offers.statuses.${o.effective_status}`),
            tone: o.effective_status === 'expired' ? 'neg' : o.effective_status === 'changes_requested' ? 'warn' : 'neutral',
          },
        }))
      }
    />
  )
}

/** One policy a row, by what it says at the right. */
function PolicyList({
  k,
  to,
  pick,
  badge,
  meta,
  target = '',
}: {
  k: 'renewals' | 'premium' | 'lossRatio'
  to: string
  pick: (rows: PolicyPortfolioRow[]) => PolicyPortfolioRow[]
  badge: (row: PolicyPortfolioRow) => { label: string; tone?: BadgeTone }
  meta: (row: PolicyPortfolioRow) => string
  target?: string
}) {
  const { b, join } = useWords()
  return (
    <ListPanel
      title={b(k)}
      to={to}
      query={usePolicyPortfolio()}
      empty={b(`${k}Empty`)}
      lines={(rows) =>
        pick(rows).map((p) => ({
          id: p.policy_id,
          to: `/policies/${p.policy_id}${target}`,
          title: p.policyholder_name,
          meta: join(p.policy_number, meta(p)),
          badge: badge(p),
        }))
      }
    />
  )
}

function Renewals() {
  const { b, locale } = useWords()
  return (
    <PolicyList
      k="renewals"
      to="/policies?view=registry"
      pick={policiesToRenew}
      meta={(p) => b('expiresOn', { date: formatDate(p.expiry_date, locale) })}
      badge={(p) => ({ label: b('daysLeft', { count: p.days_to_expiry }), tone: p.days_to_expiry <= 30 ? 'warn' : 'neutral' })}
    />
  )
}

function PremiumPastDue() {
  const { b, amount } = useWords()
  return (
    <PolicyList
      k="premium"
      to="/policies?view=registry"
      target="?tab=premium"
      pick={premiumPastDue}
      meta={(p) => b('premiumOf', { total: amount(p.premium_base, p.currency_code) })}
      badge={(p) => ({ label: amount(p.premium_overdue, p.currency_code), tone: 'neg' })}
    />
  )
}

function WorstLossRatios() {
  const { b, amount, locale } = useWords()
  return (
    <PolicyList
      k="lossRatio"
      to="/policies?view=overview"
      pick={(rows) => worstLossRatios(rows, rows.length)}
      meta={(p) => b('incurred', { amount: amount(p.incurred, p.currency_code) })}
      badge={(p) => {
        const pct = num(p.loss_ratio_pct) ?? 0
        return { label: formatPercent(pct / 100, locale, 0), tone: pct >= 100 ? 'neg' : pct >= 60 ? 'warn' : 'neutral' }
      }}
    />
  )
}

function DeclarationsToWork() {
  const { b, t, amount, join, locale } = useWords()
  return (
    <ListPanel
      title={b('declarations')}
      to="/declarations"
      query={useDeclarations()}
      empty={b('declarationsEmpty')}
      lines={(rows) =>
        rows
          .filter((d) => d.status === 'submitted' || d.status === 'disputed')
          .sort((x, y) => x.status.localeCompare(y.status) || x.period_start.localeCompare(y.period_start))
          .map((d) => ({
            id: d.id,
            to: `/declarations/${d.id}`,
            title: d.policies?.legal_entities?.name ?? d.policies?.policy_number ?? EM_DASH,
            meta: join(
              d.policies?.policy_number,
              formatPeriod(d.period_start, d.period_end, locale),
              amount(d.total_insurable_turnover, d.currency_code),
            ),
            badge: { label: t(`declarations.statuses.${d.status}`), tone: d.status === 'disputed' ? 'warn' : 'neutral' },
          }))
      }
    />
  )
}

// Directors -----------------------------------------------------------------

function PermitsWaiting() {
  const { b, t, amount, join } = useWords()
  const { roles, session } = useAuth()
  return (
    <ListPanel
      title={b('permits')}
      to="/permits"
      query={usePermits()}
      empty={b('permitsEmpty')}
      lines={(rows) =>
        openFirst(rows, roles, session?.user.id ?? null).map((p) => {
          const mine = answerAs(p, roles, session?.user.id ?? null)
          return {
            id: p.id,
            to: `/permits?item=${p.id}`,
            title: p.entity_name,
            meta: join(amount(p.amount, p.currency_code), p.claim_number ?? p.policy_number),
            badge:
              mine && 'role' in mine
                ? { label: b('permitsYours'), tone: 'warn' }
                : { label: t(`permits.status.${p.status}`), tone: p.status === 'approved' ? 'pos' : 'neutral' },
          }
        })
      }
    />
  )
}

// Claims --------------------------------------------------------------------

function ClaimsToWork() {
  const { b, t, amount, join, locale } = useWords()
  return (
    <ListPanel
      title={b('claimsToWork')}
      to="/claims"
      query={useClaims()}
      empty={b('claimsToWorkEmpty')}
      lines={(rows) =>
        claimsToWork(rows).map((c) => ({
          id: c.id,
          to: `/claims/${c.id}`,
          title: `${c.policyholder_name} → ${c.buyer_name}`,
          meta: join(
            c.claim_number,
            amount(c.approved_indemnity ?? c.claimed_amount, c.currency_code),
            c.filed_at ? b('filedOn', { date: formatDate(c.filed_at, locale) }) : null,
          ),
          badge: {
            label: t(`claims.statuses.${c.status}`),
            tone: c.status === 'approved' || c.status === 'partially_approved' ? 'pos' : 'neutral',
          },
        }))
      }
    />
  )
}

function Collections() {
  const { b, t, join, locale } = useWords()
  const today = todayIso()
  return (
    <ListPanel
      title={b('collection')}
      to="/claims?view=collection"
      query={useCollections()}
      empty={b('collectionEmpty')}
      lines={(rows) =>
        casesToWork(rows, today).map((c) => {
          const why = attentionOf(c, today)[0]
          return {
            id: c.id,
            to: `/claims/collection/${c.id}`,
            title: c.debtor_name,
            meta: join(
              `${formatAmount(c.remaining, locale)} ${c.currency_code}`,
              c.next_on && formatDate(c.next_on, locale),
              c.next_action,
            ),
            badge: why
              ? { label: t(`collection.attention.${why}`), tone: why === 'limitation' || why === 'plan' ? 'neg' : 'warn' }
              : { label: t(`collection.stages.${c.stage}`) },
          }
        })
      }
    />
  )
}

// Data management -----------------------------------------------------------

function DataRequests() {
  const { b, t, join, locale } = useWords()
  const { session } = useAuth()
  const me = session?.user.id
  const companies = useDataFreshness()
  const nameOf = new Map(companies.data?.map((c) => [c.entity_id, c.name]) ?? [])
  return (
    <ListPanel
      title={b('dataRequests')}
      to="/data?view=queue"
      query={useEntityRequests()}
      empty={b('dataRequestsEmpty')}
      lines={(rows) =>
        dataRequestsToWork(rows, me).map((r) => ({
          id: r.id,
          to: `/data/requests/${r.id}`,
          title: r.requested_name ?? nameOf.get(r.entity_id ?? '') ?? r.request_number,
          meta: join(r.request_number, t(`data.kinds.${r.kind}`), b('since', { date: formatDate(r.created_at, locale) })),
          badge:
            r.assigned_to === null
              ? { label: b('unassigned'), tone: 'warn' }
              : r.assigned_to === me
                ? { label: b('yours'), tone: 'accent' }
                : undefined,
        }))
      }
    />
  )
}

function LimitsWaitingForData() {
  const { b, t } = useWords()
  return (
    <ListPanel
      title={b('limitsWaiting')}
      to="/data?view=queue"
      query={useLimitQueue()}
      empty={b('limitsWaitingEmpty')}
      lines={(rows) =>
        limitsWaitingForData(rows).map((r) => ({
          id: r.request_id,
          to: itemLink(`limit:${r.request_id}`),
          title: r.buyer_name,
          meta: (r.information_gaps ?? []).map((g) => t(`limits.information.gaps.${g}`)).join(' · '),
        }))
      }
    />
  )
}

function CompaniesToComplete() {
  const { b, t, locale } = useWords()
  return (
    <ListPanel
      title={b('companies')}
      to="/data?view=freshness"
      query={useDataFreshness()}
      empty={b('companiesEmpty')}
      lines={(rows) =>
        staleData(rows).map((r) => ({
          id: r.entity_id,
          to: `/entities/${r.entity_id}`,
          title: r.name,
          meta: r.latest_period_end ? b('latestPeriod', { date: formatDate(r.latest_period_end, locale) }) : null,
          badge: { label: t(`data.freshness.reasons.${r.reason}`), tone: r.reason === 'no_statements' ? 'neg' : 'warn' },
        }))
      }
    />
  )
}

// Administration ------------------------------------------------------------

function ReferenceSources() {
  const { b, locale } = useWords()
  const query = useReferenceSources()
  return (
    <ListPanel
      title={b('sources')}
      to="/admin?tab=risk"
      query={query}
      empty={b('sourcesEmpty')}
      shown={8}
      lines={(rows) =>
        rows.map((s) => ({
          id: s.key,
          to: s.to,
          title: s.name,
          meta: s.date ? b('asOf', { date: formatDate(s.date, locale) }) : null,
          badge: { label: b(`source.${s.state}`), tone: s.state === 'current' ? 'pos' : 'neg' },
        }))
      }
    />
  )
}

function UsersByRole() {
  const { b, t } = useWords()
  return (
    <BarsPanel
      title={b('usersByRole')}
      to="/admin?tab=users"
      query={useAdminUsers()}
      empty={b('usersByRoleEmpty')}
      bars={(rows) => usersByRole(rows, USER_ROLES).map((r) => ({ ...r, label: t(`roles.${r.key}`) }))}
    />
  )
}

/** Read-only oversight: how much business the system carries. */
function BookInShort() {
  const { b, t, locale } = useWords()
  const policies = usePolicyPortfolio()
  const limits = useCreditPortfolio()
  const claims = useClaims()
  const overdues = useOverdueNotifications()
  const all = [policies, limits, claims, overdues]
  const seesLimits = canAccessPath(useAuth().roles, '/limits')
  const loaded = all.every((q) => q.data !== undefined)
  // A list, not bars: policies and limits share no axis.
  const line = (id: string, to: string, title: string, count: number): Line => ({
    id,
    to,
    title,
    badge: <span className="text-body font-semibold text-slate-800 tabular-nums">{formatAmount(count, locale)}</span>,
  })
  return (
    <ListPanel
      title={t('dashboard.kpis')}
      to="/policies?view=overview"
      query={{ data: loaded ? true : undefined, isError: all.some((q) => q.isError) }}
      empty={t('dashboard.board.bookEmpty')}
      lines={() => [
        line('policies', '/policies?view=overview', t('dashboard.role.activePolicies'), policies.data!.filter((p) => p.status === 'active').length),
        ...(seesLimits ? [line('limits', '/limits?view=overview', b('limitsInForceTitle'), limits.data!.length)] : []),
        line('claims', '/claims', t('dashboard.role.claims'), claimStages(claims.data!).reduce((n, s) => n + s.count, 0)),
        line('overdues', '/overdues', t('dashboard.role.overdues'), overduesLongest(overdues.data!).length),
      ]}
    />
  )
}
