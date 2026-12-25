/**
 * «Резервы» (0117): what the company still has to pay, by the Regulation and
 * by its own estimate, before and after the reinsurers' part.
 */

import { CalendarCheck2, Scale, ShieldCheck, Umbrella } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'

import { KpiCard, SectionPage } from '../../components/ui'
import { todayIso } from '../../components/ui/dateEntry'
import { formatAmount, formatCompact, formatDate } from '../../lib/format'
import { useReservePosition, useValuations } from './api'
import { LossesView } from './LossesView'
import { RESERVE_VIEWS, parseReserveView, sumLines, totalOf } from './model'
import { OverviewView } from './OverviewView'
import { PoliciesView } from './PoliciesView'
import { ValuationsView } from './ValuationsView'

export function ReservesSection() {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const view = parseReserveView(params.get('view'))
  return (
    <SectionPage
      title={t('nav.reserves')}
      subtitle={t('reserves.subtitle')}
      tabs={RESERVE_VIEWS.map((key) => ({ key, label: t(`reserves.views.${key}`) }))}
      active={view}
      onChange={(key) => setParams({ view: key }, { replace: true })}
      figures={<Figures />}
    >
      {view === 'overview' ? (
        <OverviewView />
      ) : view === 'claims' ? (
        <LossesView />
      ) : view === 'policies' ? (
        <PoliciesView />
      ) : (
        <ValuationsView />
      )}
    </SectionPage>
  )
}

function Figures() {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const { data } = useReservePosition(todayIso())
  const { data: valuations } = useValuations()
  const { components, missingRates } = useMemo(() => sumLines(data ?? []), [data])
  const statutory = totalOf(components, 'statutory')
  const estimate = totalOf(components, 'estimate')
  const last = valuations?.find((v) => v.cancelled_at === null)
  const uzs = (v: number) => ({
    value: data ? formatCompact(v, locale) : undefined,
    unit: 'UZS',
    title: `${formatAmount(v, locale)} UZS`,
  })
  const missing =
    missingRates > 0 ? t('portfolio.credit.exposureMissing', { count: missingRates }) : undefined
  return (
    <>
      <KpiCard
        tone="inverse"
        icon={<Scale />}
        label={t('reserves.figures.statutory')}
        {...uzs(statutory.net)}
        meta={missing}
        to="/reserves?basis=statutory"
      />
      <KpiCard
        tone="inverse"
        icon={<ShieldCheck />}
        label={t('reserves.figures.estimate')}
        {...uzs(estimate.net)}
        meta={missing}
        to="/reserves?basis=estimate"
      />
      <KpiCard
        tone="inverse"
        icon={<Umbrella />}
        label={t('reserves.figures.ceded')}
        {...uzs(statutory.ceded)}
        meta={t('reserves.basis.statutory')}
      />
      <KpiCard
        tone="inverse"
        icon={<CalendarCheck2 />}
        label={t('reserves.figures.last')}
        value={valuations ? (last ? formatDate(last.as_of, locale) : '—') : undefined}
        meta={last?.valuation_number}
        to="/reserves?view=valuations"
      />
    </>
  )
}
