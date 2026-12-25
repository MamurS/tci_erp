/** One calculation kept for a reporting day: its components on both bases,
 * the lines behind them, the assumptions it used and how it has held. */

import { Download } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router-dom'

import { useAuth } from '../../auth/AuthContext'
import {
  Badge,
  Button,
  Callout,
  Card,
  DescriptionList,
  DetailHeader,
  EmptyState,
  KeyFigures,
  Segmented,
  Spinner,
} from '../../components/ui'
import { formatAmount, formatDate } from '../../lib/format'
import { useRunOff, useValuationLines, useValuations } from './api'
import { CancelModal } from './CancelModal'
import { ComponentsTable } from './ComponentsTable'
import { LossesTable } from './LossesTable'
import { BASES, lossRows, mayFixReserves, policyRows, totalOf } from './model'
import type { Basis } from './model'
import { PoliciesTable } from './PoliciesTable'

export function ValuationPage() {
  const { valuationId = '' } = useParams()
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const { actingRole } = useAuth()
  const { data, isLoading } = useValuations()
  const { data: lines } = useValuationLines(valuationId)
  const { data: runOff } = useRunOff()
  const [basis, setBasis] = useState<Basis>('statutory')
  const [cancelling, setCancelling] = useState(false)
  const losses = useMemo(() => lossRows(lines ?? []), [lines])
  const policies = useMemo(() => policyRows(lines ?? []), [lines])

  if (isLoading) return <Spinner label={t('common.loading')} />
  const v = data?.find((x) => x.id === valuationId)
  if (!v)
    return (
      <Card className="p-6">
        <EmptyState
          pictogram="search"
          title={t('reserves.valuations.notFound')}
          action={
            <Link to="/reserves?view=valuations" className="font-medium text-accent-600 hover:underline">
              {t('reserves.valuations.back')}
            </Link>
          }
        />
      </Card>
    )
  const previous = data?.find((x) => x.cancelled_at === null && x.as_of < v.as_of)
  const run = runOff?.find((r) => r.valuation_id === v.id)
  const money = (x: number) => `${formatAmount(x, locale, 0)} UZS`
  const heading = 'mb-3 text-title font-semibold text-slate-800'
  const a = v.assumptions

  const save = async () => {
    const { exportRowsToExcel } = await import('../../lib/exportTable')
    exportRowsToExcel(
      [
        t('reserves.columns.component'),
        t('reserves.columns.policy'),
        t('reserves.columns.policyholder'),
        t('reserves.columns.claim'),
        t('reserves.columns.buyer'),
        t('reserves.columns.lossDate'),
        t('reserves.columns.currency'),
        ...BASES.flatMap((b) => [
          `${t(`reserves.basis.${b}`)}: ${t('reserves.columns.gross')}`,
          `${t(`reserves.basis.${b}`)}: ${t('reserves.columns.ceded')}`,
        ]),
        t('reserves.columns.rate'),
        t('reserves.columns.lineBasis'),
      ],
      (lines ?? []).map((l) => [
        t(`reserves.components.${l.component}`),
        l.policy_number,
        l.policyholder,
        l.claim_number,
        l.buyer,
        l.loss_date,
        l.currency_code,
        l.statutory,
        l.ceded_statutory,
        l.estimate,
        l.ceded_estimate,
        l.rate_uzs,
        l.component === 'handling' ? null : t(`reserves.lineBasis.${l.basis}`),
      ]),
      `${v.valuation_number}_${v.as_of}.xlsx`,
    )
  }

  return (
    <div>
      <DetailHeader
        eyebrow={t('reserves.columns.valuation')}
        title={t('reserves.valuations.asOf', { date: formatDate(v.as_of, locale) })}
        status={
          <Badge tone={v.cancelled_at ? 'neutral' : 'pos'}>
            {t(`reserves.valuations.${v.cancelled_at ? 'cancelled' : 'kept'}`)}
          </Badge>
        }
        meta={[v.valuation_number, formatDate(v.created_at, locale), v.created_by_name].filter(Boolean)}
        actions={
          <>
            <Button variant="secondary" onClick={() => void save()} disabled={!lines?.length}>
              <Download />
              Excel
            </Button>
            {v.may_cancel && mayFixReserves(actingRole) && (
              <Button variant="danger" onClick={() => setCancelling(true)}>
                {t('reserves.actions.cancel')}
              </Button>
            )}
          </>
        }
      />
      {v.cancelled_at && (
        <Callout
          tone="neg"
          className="mb-4"
          title={t('reserves.valuations.cancelledOn', { date: formatDate(v.cancelled_at, locale) })}
        >
          {v.cancel_reason}
        </Callout>
      )}
      {v.note && (
        <Callout tone="info" className="mb-4" title={t('reserves.fix.note')}>
          {v.note}
        </Callout>
      )}
      <KeyFigures
        items={[
          { label: t('reserves.figures.statutory'), value: money(totalOf(v.components, 'statutory').net) },
          { label: t('reserves.figures.estimate'), value: money(totalOf(v.components, 'estimate').net) },
          ...(run
            ? [
                {
                  label: t('reserves.columns.runOff'),
                  value: money(Math.abs(run.result)),
                  tone: run.result < 0 ? ('neg' as const) : undefined,
                  meta: t(`reserves.runOff.${run.result < 0 ? 'short' : 'enough'}`),
                },
              ]
            : []),
        ]}
      />
      {run && (
        <p className="-mt-3 mb-6 text-small text-slate-600">
          {t('reserves.runOff.explain', {
            reserved: money(run.reserved),
            paid: money(run.paid_since),
            remaining: money(run.remaining),
          })}
        </p>
      )}

      <section className="mb-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-title font-semibold text-slate-800">{t('reserves.valuations.components')}</h2>
          <Segmented
            ariaLabel={t('reserves.basis.label')}
            value={basis}
            options={BASES.map((key) => ({ key, label: t(`reserves.basis.${key}`) }))}
            onChange={(key) => setBasis(key as Basis)}
          />
        </div>
        <ComponentsTable sums={v.components} basis={basis} previous={previous?.components} />
        <p className="mt-3 text-caption text-slate-600">
          {t('reserves.inUzs')}
          {previous && ` ${t('reserves.comparedWith', { date: formatDate(previous.as_of, locale) })}`}
        </p>
      </section>
      {losses.length > 0 && (
        <section className="mb-6">
          <h2 className={heading}>{t('reserves.views.claims')}</h2>
          <LossesTable id="reserve-valuation-claims" rows={losses} />
        </section>
      )}
      <section className="mb-6">
        <h2 className={heading}>{t('reserves.views.policies')}</h2>
        <PoliciesTable id="reserve-valuation-policies" rows={lines ? policies : null} />
      </section>
      <section>
        <h2 className={heading}>{t('reserves.assumptions.used')}</h2>
        <Card className="p-5">
          <DescriptionList
            columns={2}
            items={[
              { label: t('reserves.assumptions.acquisition_pct'), value: `${a.acquisition_pct}%` },
              { label: t('reserves.assumptions.prevention_pct'), value: `${a.prevention_pct}%` },
              { label: t('reserves.assumptions.handling_pct'), value: `${a.handling_pct}%` },
              { label: t('reserves.assumptions.ibnr_min_pct'), value: `${a.ibnr_min_pct}%` },
              { label: t('reserves.assumptions.loss_ratio_pct'), value: `${a.loss_ratio_pct}%` },
              { label: t('reserves.assumptions.reporting_lag_months'), value: a.reporting_lag_months },
              { label: t('reserves.assumptions.overdue_pct'), value: a.overdue_pct.map((p) => `${p}%`).join(' / ') },
            ]}
          />
        </Card>
      </section>
      {cancelling && <CancelModal valuation={v} onClose={() => setCancelling(false)} />}
    </div>
  )
}
