/** The bills and the money of a period, for the accounting department: read on
 * screen, taken away as one Excel sheet. */

import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FileDown } from 'lucide-react'

import { usePageSearch } from '../../components/layout/usePageSearch'
import {
  Badge,
  Button,
  COL,
  Callout,
  Card,
  DateInput,
  EmptyState,
  Field,
  KeyFigures,
  SkeletonRows,
  Table,
  Truncate,
  ViewBar,
  labelCol,
} from '../../components/ui'
import { EM_DASH, formatAmount, formatDate } from '../../lib/format'
import { searchRows } from '../../lib/pageSearch'
import { refusalKey } from '../../lib/refusals'
import { todayIso } from '../../components/ui/dateEntry'
import { useMovements } from './api'
import { PERIODS, SHEET_COLUMNS, flowTotals, periodDates, sheetRow, validPeriod } from './movements'
import type { Movement } from './movements'

const COLUMNS = [COL.date, labelCol('accountingKind'), COL.fill, COL.code, COL.money]

export function AccountingView() {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const today = todayIso()
  const [dates, setDates] = useState(() => periodDates('lastMonth', today))
  const { data, isLoading, error } = useMovements(dates.from, dates.to)
  const { query } = usePageSearch('premium')
  const [exporting, setExporting] = useState(false)
  const kindOf = (m: Movement) => t(`receivables.accounting.kinds.${m.kind}`)
  const rows = useMemo(
    () =>
      searchRows(data ?? [], query, (m: Movement) => [
        m.counterparty,
        m.tax_id,
        m.document,
        m.policy_number,
        m.claim_number,
        m.currency_code,
        String(m.amount),
        t(`receivables.accounting.kinds.${m.kind}`),
      ]),
    [data, query, t],
  )
  const totals = useMemo(() => flowTotals(rows), [rows])
  const valid = validPeriod(dates.from, dates.to)

  const save = async () => {
    setExporting(true)
    try {
      const { exportRowsToExcel } = await import('../../lib/exportTable')
      exportRowsToExcel(
        SHEET_COLUMNS.map((c) => t(`receivables.accounting.columns.${c}`)),
        rows.map((m) => sheetRow(m, kindOf(m))),
        `TCI_${dates.from}_${dates.to}.xlsx`,
      )
    } finally {
      setExporting(false)
    }
  }

  return (
    <div>
      <ViewBar hint={t('receivables.accounting.hint')} />
      <div className="mb-6 flex flex-wrap items-end gap-4">
        <Field label={t('receivables.accounting.from')} className="w-[calc(50%-0.5rem)] sm:w-44">
          <DateInput value={dates.from} onChange={(from) => setDates({ ...dates, from })} max={dates.to || today} />
        </Field>
        <Field label={t('receivables.accounting.to')} className="w-[calc(50%-0.5rem)] sm:w-44">
          <DateInput value={dates.to} onChange={(to) => setDates({ ...dates, to })} min={dates.from} max={today} />
        </Field>
        {PERIODS.map((p) => (
          <Button key={p} variant="ghost" onClick={() => setDates(periodDates(p, today))}>
            {t(`receivables.accounting.periods.${p}`)}
          </Button>
        ))}
        <Button
          variant="accent"
          className="sm:ms-auto"
          disabled={!valid || !rows.length || exporting}
          aria-busy={exporting}
          onClick={() => void save()}
        >
          <FileDown aria-hidden />
          {t('receivables.accounting.export')}
        </Button>
      </div>

      {error ? (
        <Callout tone="neg" title={t(refusalKey(error))} />
      ) : !valid ? (
        <Callout tone="warn" title={t('receivables.accounting.badPeriod')} />
      ) : !isLoading && !rows.length ? (
        <Card className="p-6">
          <EmptyState
            pictogram={query.trim() ? 'search' : undefined}
            title={t(query.trim() ? 'common.noMatches' : 'receivables.accounting.empty')}
            hint={t(query.trim() ? 'common.noMatchesHint' : 'receivables.accounting.emptyHint')}
          />
        </Card>
      ) : (
        <>
          <KeyFigures
            className="mb-6"
            items={totals.map((x) => ({
              label: t(`receivables.accounting.flows.${x.flow}`),
              value: `${formatAmount(x.uzs, locale)} UZS`,
              meta: x.missingRates ? t('receivables.missingRates', { count: x.missingRates }) : undefined,
            }))}
          />
          <Table id="premium-accounting" columns={COLUMNS} stickyHead freezeFirst>
            <thead>
              <tr>
                <th>{t('receivables.accounting.columns.date')}</th>
                <th>{t('receivables.accounting.columns.kind')}</th>
                <th>{t('receivables.accounting.columns.counterparty')}</th>
                <th>{t('receivables.accounting.columns.document')}</th>
                <th className="num">{t('receivables.accounting.amount')}</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <SkeletonRows columns={COLUMNS.length} />
              ) : (
                rows.map((m) => (
                  <tr key={m.movement_id}>
                    <td>{formatDate(m.moved_on, locale)}</td>
                    <td>
                      <Badge tone={m.amount < 0 ? 'warn' : m.flow === 'received' ? 'pos' : m.flow === 'paid' ? 'accent' : 'neutral'}>
                        {kindOf(m)}
                      </Badge>
                    </td>
                    <td>
                      <Truncate text={m.counterparty ?? EM_DASH} className="max-w-none font-medium" />
                      <span className="block text-caption text-slate-500">
                        {[m.claim_number ?? m.policy_number, m.tax_id].filter(Boolean).join(' · ')}
                      </span>
                    </td>
                    <td>
                      <Truncate text={m.document ?? EM_DASH} />
                    </td>
                    <td className="num font-semibold text-slate-800">
                      {formatAmount(m.amount, locale, 2)} {m.currency_code}
                      {m.currency_code !== 'UZS' && (
                        <span className="block text-caption font-normal text-slate-500">
                          {m.amount_uzs === null
                            ? t('receivables.accounting.noRate')
                            : `${formatAmount(m.amount_uzs, locale, 2)} UZS`}
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </Table>
        </>
      )}
    </div>
  )
}
