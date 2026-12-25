/**
 * «Перестрахование» (0109): what the company passes on and what stays with
 * it. The treaties, each buyer's risk split between them, and the reinsurers'
 * part of the claims, the accounts settled with them, as views of one section (?view=).
 */

import { AlertTriangle, Building2, Landmark, Umbrella } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'

import { KpiCard, SectionPage } from '../../components/ui'
import { formatAmount, formatCompact, formatPercent } from '../../lib/format'
import { AccountsView } from './AccountsView'
import { useBuyerRetentions } from './api'
import { BuyersView } from './BuyersView'
import { ClaimsView } from './ClaimsView'
import { REINSURANCE_VIEWS, bookTotals, parseReinsuranceView } from './model'
import { TreatiesView } from './TreatiesView'

export function ReinsuranceSection() {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const view = parseReinsuranceView(params.get('view'))
  return (
    <SectionPage
      title={t('nav.reinsurance')}
      subtitle={t('reinsurance.subtitle')}
      tabs={REINSURANCE_VIEWS.map((key) => ({ key, label: t(`reinsurance.views.${key}`) }))}
      active={view}
      onChange={(key) => setParams({ view: key }, { replace: true })}
      figures={<Figures />}
    >
      {view === 'treaties' ? (
        <TreatiesView />
      ) : view === 'buyers' ? (
        <BuyersView />
      ) : view === 'claims' ? (
        <ClaimsView />
      ) : (
        <AccountsView />
      )}
    </SectionPage>
  )
}

function Figures() {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const { data } = useBuyerRetentions()
  const totals = useMemo(() => bookTotals(data ?? []), [data])
  const uzs = (v: number) => ({
    value: data ? formatCompact(v, locale) : undefined,
    unit: 'UZS',
    title: `${formatAmount(v, locale)} UZS`,
  })
  return (
    <>
      <KpiCard
        tone="inverse"
        icon={<Landmark />}
        label={t('reinsurance.figures.net')}
        {...uzs(totals.net)}
        meta={
          totals.missingRates > 0
            ? t('portfolio.credit.exposureMissing', { count: totals.missingRates })
            : undefined
        }
        to="/reinsurance?view=buyers"
      />
      <KpiCard
        tone="inverse"
        icon={<Umbrella />}
        label={t('reinsurance.figures.ceded')}
        {...uzs(totals.ceded)}
        meta={totals.cededShare === null ? undefined : formatPercent(totals.cededShare, locale)}
      />
      <KpiCard
        tone="inverse"
        icon={<Building2 />}
        label={t('reinsurance.figures.largest')}
        {...uzs(totals.largest?.net_uzs ?? 0)}
        meta={totals.largest?.entity_name}
      />
      <KpiCard
        tone="inverse"
        icon={<AlertTriangle />}
        label={t('reinsurance.figures.attention')}
        value={data ? formatAmount(totals.attention, locale) : undefined}
        to="/reinsurance?view=buyers"
      />
    </>
  )
}
