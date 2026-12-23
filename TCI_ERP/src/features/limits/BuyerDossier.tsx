/**
 * The buyer dossier beside the decision (audit 2026-12): arguments for and
 * against by rule (dossier.ts), what we already carry on the debtor across
 * ALL policies, its overdue accounts and claims, three years of figures and
 * the decisions taken before — on the page where the limit is decided.
 */

import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { CircleMinus, CirclePlus } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge, Card, HumanAmount, SectionTitle, Skeleton } from '../../components/ui'
import { todayIso } from '../../components/ui/dateEntry'
import { EM_DASH, formatAmount, formatCompact, formatDate, formatPercent } from '../../lib/format'
import { useClaims } from '../claims'
import { isOpen as claimIsOpen } from '../claims/machine'
import { useStatements } from '../entities/api'
import { useAssessments } from '../entities/rating/assessmentsApi'
import { useOverdueNotifications } from '../overdue/api'
import { useBuyerDecisions, useBuyerExposure } from './api'
import { useSuggestedInCurrency } from './useSuggestedInCurrency'
import { dossierPoints, dossierYears } from './dossier'
import type { DossierPoint } from './dossier'
import { outcomeTone } from './machine'
import type { LimitRequestWithRefs } from './types'

const DECISIONS_SHOWN = 4

export function BuyerDossier({ request }: { request: LimitRequestWithRefs }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const buyer = request.entity_id
  const statements = useStatements(buyer)
  const assessments = useAssessments(buyer)
  const decisions = useBuyerDecisions(buyer)
  const exposure = useBuyerExposure(buyer)
  const overdues = useOverdueNotifications()
  const claims = useClaims({ entityId: buyer })
  const latest = assessments.data?.[0] ?? null
  const recommended = useSuggestedInCurrency(
    latest?.suggested_limit ?? null,
    latest?.limit_currency ?? null,
    request.currency_code,
  )

  const queries = [statements, assessments, decisions, exposure, overdues, claims]
  // «No overdue accounts on record» is only said once the record was read.
  if (queries.some((q) => q.isError)) {
    return (
      <Card className="flex flex-col gap-3 p-5">
        <SectionTitle>{t('limits.dossier.title')}</SectionTitle>
        <p role="alert" className="text-small text-neg-500">{t('limits.dossier.failed')}</p>
      </Card>
    )
  }
  if (queries.some((q) => q.isLoading)) {
    return (
      <Card className="flex flex-col gap-3 p-5" aria-busy>
        <SectionTitle>{t('limits.dossier.title')}</SectionTitle>
        <Skeleton className="h-16" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
      </Card>
    )
  }

  const buyerOverdues = (overdues.data ?? []).filter((o) => o.buyer_entity_id === buyer)
  const openOverdues = buyerOverdues.filter((o) => o.status === 'open')
  const buyerClaims = claims.data ?? []
  const openClaims = buyerClaims.filter((c) => claimIsOpen(c.status))
  const past = decisions.data ?? []
  const years = dossierYears(statements.data ?? [])
  const points = dossierPoints({
    years,
    latestPeriodEnd: (statements.data ?? []).reduce<string | null>(
      (max, s) => (max === null || s.period_end_date > max ? s.period_end_date : max),
      null,
    ),
    grades: (assessments.data ?? []).map((a) => a.rating_grade),
    openOverdues,
    resolvedOverdues: buyerOverdues.length - openOverdues.length,
    openClaims: openClaims.length,
    closedClaims: buyerClaims.filter((c) => !claimIsOpen(c.status) && Number(c.approved_indemnity ?? 0) > 0)
      .length,
    revocations: past.filter((d) => d.outcome === 'revoked').length,
    requested: Number(request.requested_amount),
    recommended: recommended.value,
    today: todayIso(),
  })
  const against = points.filter((p) => p.side === 'against')
  const pro = points.filter((p) => p.side === 'for')
  const exposureUzs = exposure.data?.exposure_uzs ?? null

  return (
    <Card className="flex flex-col gap-5 p-5" data-buyer-dossier>
      <div>
        <SectionTitle>{t('limits.dossier.title')}</SectionTitle>
        <p className="mt-1 text-caption text-slate-500">{t('limits.dossier.rulesNote')}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Points title={t('limits.dossier.against')} points={against} empty={t('limits.dossier.noAgainst')} />
        <Points title={t('limits.dossier.for')} points={pro} empty={t('limits.dossier.noFor')} />
      </div>

      <dl className="grid grid-cols-[repeat(auto-fit,minmax(calc(7rem*var(--ui-text,1)),1fr))] gap-3 border-t border-slate-200 pt-4">
        <Fact
          label={t('limits.dossier.exposure')}
          note={[
            t('limits.dossier.exposurePolicies', { count: exposure.data?.policies_count ?? 0 }),
            exposure.data?.missing_rates
              ? t('limits.dossier.exposureMissing', { count: exposure.data.missing_rates })
              : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        >
          <HumanAmount value={Number(exposureUzs ?? 0)} decimals={1} /> UZS
        </Fact>
        <Fact
          label={t('limits.dossier.overdues')}
          note={t('limits.dossier.of', { count: buyerOverdues.length })}
          tone={openOverdues.length > 0 ? 'neg' : undefined}
        >
          {formatAmount(openOverdues.length, locale, 0)}
        </Fact>
        <Fact
          label={t('limits.dossier.claims')}
          note={t('limits.dossier.of', { count: buyerClaims.length })}
          tone={openClaims.length > 0 ? 'neg' : undefined}
        >
          {formatAmount(openClaims.length, locale, 0)}
        </Fact>
      </dl>

      <section className="border-t border-slate-200 pt-4">
        {years.length === 0 ? (
          <p className="text-small text-slate-500">{t('limits.dossier.noYears')}</p>
        ) : (
          // Large text: the figures scroll in their own box, never the page.
          <div className="overflow-x-auto">
            <YearsTable years={years} locale={locale} />
          </div>
        )}
      </section>

      <section className="border-t border-slate-200 pt-4">
        <h3 className="text-small font-semibold text-slate-700">{t('limits.dossier.decisions')}</h3>
        {past.length === 0 ? (
          <p className="mt-2 text-small text-slate-500">{t('limits.dossier.noDecisions')}</p>
        ) : (
          <ul className="mt-2 flex flex-col divide-y divide-slate-100">
            {past.slice(0, DECISIONS_SHOWN).map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-small">
                <span className="num text-slate-500">{formatDate(d.decided_at, locale)}</span>
                <Badge tone={outcomeTone(d.outcome)}>{t(`limits.outcomes.${d.outcome}`)}</Badge>
                {d.approved_amount !== null && (
                  <span className="num font-semibold whitespace-nowrap">
                    {formatAmount(Number(d.approved_amount), locale)} {d.currency_code}
                  </span>
                )}
                <span className="ml-auto text-caption text-slate-500">
                  {d.credit_limit_requests.policies?.policy_number ??
                    d.credit_limit_requests.insurance_requests?.request_number}
                </span>
              </li>
            ))}
          </ul>
        )}
        {past.length > DECISIONS_SHOWN && (
          <Link
            to={`/entities/${buyer}?tab=limits`}
            className="mt-2 inline-block text-small font-medium text-accent-700 hover:underline"
          >
            {t('limits.dossier.allDecisions')} ({past.length}) →
          </Link>
        )}
      </section>
    </Card>
  )
}

function Points({ title, points, empty }: { title: string; points: DossierPoint[]; empty: string }) {
  const { t } = useTranslation()
  return (
    <section>
      <h3 className="text-small font-semibold text-slate-700">{title}</h3>
      {points.length === 0 ? (
        <p className="mt-2 text-small text-slate-500">{empty}</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-2">
          {points.map((p) => (
            <li key={p.key} className="flex items-start gap-2 text-small text-slate-800">
              {p.side === 'against' ? (
                <CircleMinus aria-hidden className="mt-0.5 size-4 shrink-0 text-neg-500" />
              ) : (
                <CirclePlus aria-hidden className="mt-0.5 size-4 shrink-0 text-pos-500" />
              )}
              {t(`limits.dossier.points.${p.key}`, p.params)}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Fact({
  label,
  note,
  tone,
  children,
}: {
  label: string
  note: string
  tone?: 'neg'
  children: ReactNode
}) {
  return (
    <div className="flex min-w-0 flex-col">
      <dt className="text-caption text-slate-500">{label}</dt>
      <dd className={`mt-auto pt-1 font-display text-title font-bold tabular-nums ${tone === 'neg' ? 'text-neg-500' : 'text-slate-900'}`}>
        {children}
      </dd>
      <dd className="text-caption text-slate-500">{note}</dd>
    </div>
  )
}

function YearsTable({ years, locale }: { years: ReturnType<typeof dossierYears>; locale: string }) {
  const { t } = useTranslation()
  // One caption currency only when every year shares it.
  const one = years.every((y) => y.currency === years[0].currency)
  const money = (v: number | null, ccy: string) =>
    v === null ? EM_DASH : `${formatCompact(v, locale, 1)}${one ? '' : ` ${ccy}`}`
  const rows: { key: string; cell: (y: (typeof years)[number]) => string; bad?: (y: (typeof years)[number]) => boolean }[] = [
    { key: 'revenue', cell: (y) => money(y.revenue, y.currency) },
    { key: 'netProfit', cell: (y) => money(y.netProfit, y.currency), bad: (y) => (y.netProfit ?? 0) < 0 },
    {
      key: 'equityRatio',
      cell: (y) => (y.equityRatio === null ? EM_DASH : formatPercent(y.equityRatio, locale, 0)),
      bad: (y) => (y.equityRatio ?? 0) < 0,
    },
    { key: 'payablesDays', cell: (y) => (y.payablesDays === null ? EM_DASH : formatAmount(y.payablesDays, locale, 0)) },
  ]
  return (
    <table className="w-full text-small">
      <thead>
        <tr className="text-slate-500">
          <th scope="col" className="pb-1 text-left font-semibold text-slate-700">
            {one ? t('limits.dossier.years', { currency: years[0].currency }) : t('limits.dossier.year')}
          </th>
          {years.map((y) => (
            <th key={y.year} scope="col" className="num pb-1 pl-3 text-right font-medium">
              {y.year}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key} className="border-t border-slate-100">
            <th scope="row" className="py-2 text-left font-normal text-slate-600">
              {t(`limits.dossier.${row.key}`)}
            </th>
            {years.map((y) => (
              <td
                key={y.year}
                className={`num py-2 pl-3 text-right whitespace-nowrap ${row.bad?.(y) ? 'text-neg-500' : 'text-slate-900'}`}
              >
                {row.cell(y)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
