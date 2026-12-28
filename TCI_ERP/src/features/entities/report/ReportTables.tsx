/**
 * The risk report's tables: statements with shares and trend arrows, ratio
 * tables with a change column, the group's key-company rankings and its
 * structure. Pure layout over report/model.ts — no data access, no maths
 * beyond formatting.
 */

import type { TFunction } from 'i18next'

import { EM_DASH, formatAmount, formatSignedPercent } from '../../../lib/format'
import type { StatementBundle } from '../types'
import type { MemberFigures, MemberMetric, RatioChange, RatioTable, StatementRow, TableUnit, Tone, Trend } from './model'
import { shareOf, tableUnit, topMembers } from './model'

const toneClass = (tone: Tone) => (tone === 'pos' ? 'is-pos' : tone === 'neg' ? 'is-neg' : '')

export function Arrow({ trend, tone }: { trend: Trend; tone: Tone }) {
  if (!trend) return <span className="rpt-arrow" />
  return (
    <span className={`rpt-arrow ${toneClass(tone)}`} aria-hidden>
      {trend === 'up' ? '▲' : '▼'}
    </span>
  )
}

/** A figure too small for the table's unit keeps a decimal instead of
 * reading as zero. */
function inUnit(value: number, unit: TableUnit, locale: string): string {
  const v = value / unit
  return formatAmount(v, locale, v !== 0 && Math.abs(v) < 0.5 ? 2 : 0)
}

/** «млн KRW», «тыс. KRW» or the currency alone. */
function unitLabel(unit: TableUnit, currency: string, t: TFunction): string {
  return unit === 1 ? currency : t(`report.units.${unit === 1_000 ? 'thousand' : 'million'}`, { currency })
}

function Amount({ value, locale, unit = 1 }: { value: number | null; locale: string; unit?: TableUnit }) {
  return (
    <span className={value !== null && value < 0 ? 'is-neg' : ''}>
      {value === null ? EM_DASH : inUnit(value, unit, locale)}
    </span>
  )
}

/** Share of the base in percent points, one decimal; null stays a dash. */
function share(value: number | null, locale: string): string {
  return value === null ? EM_DASH : formatAmount(value * 100, locale, 1)
}

export function StatementReportTable({
  t,
  locale,
  columns,
  rows,
  currency,
  kind,
}: {
  t: TFunction
  locale: string
  columns: StatementBundle[]
  rows: StatementRow[]
  currency: string
  kind: 'bs' | 'pl'
}) {
  const unit = tableUnit(rows.flatMap((r) => r.cells.map((c) => c.value)))
  return (
    <table className="rpt-table">
      <thead>
        <tr>
          <th>
            {t(kind === 'bs' ? 'report.tables.bsItems' : 'report.tables.plItems')}, {unitLabel(unit, currency, t)}
          </th>
          {columns.map((c, i) => (
            <StatementHead
              key={c.id}
              latest={i === columns.length - 1}
              label={String(c.fiscal_year)}
              share={t(kind === 'bs' ? 'report.tables.pctTotalAssets' : 'report.tables.pctRevenue')}
            />
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr
            key={row.def.labelKey}
            className={
              row.def.level === 'grand'
                ? 'is-grand'
                : row.def.level === 'subtotal'
                  ? 'is-subtotal'
                  : ''
            }
          >
            <td>{t(`report.rows.${row.def.labelKey}`)}</td>
            {row.cells.map((cell, i) => (
              <CellPair
                key={columns[i]?.id ?? i}
                cell={cell}
                locale={locale}
                unit={unit}
                latest={i === columns.length - 1}
              />
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function StatementHead({ label, share: shareLabel, latest }: { label: string; share: string; latest: boolean }) {
  const tint = latest ? 'is-latest' : ''
  return (
    <>
      <th className={tint}>{label}</th>
      <th className={tint} style={{ width: '10%' }}>{shareLabel}</th>
    </>
  )
}

function CellPair({
  cell,
  locale,
  unit,
  latest,
}: {
  cell: StatementRow['cells'][number]
  locale: string
  unit: TableUnit
  latest: boolean
}) {
  const tint = latest ? 'is-latest' : ''
  return (
    <>
      <td className={`rpt-num ${tint}`}>
        <Amount value={cell.value} locale={locale} unit={unit} />
        <Arrow trend={cell.trend} tone={cell.tone} />
      </td>
      <td className={`rpt-num is-share ${tint} ${cell.share !== null && cell.share < 0 ? 'is-neg' : ''}`}>
        {share(cell.share, locale)}
      </td>
    </>
  )
}

function ratioValue(table: RatioTable, value: number | null, locale: string, unit: TableUnit): string {
  if (value === null) return EM_DASH
  if (table.format === 'percent') return formatAmount(value * 100, locale, 2)
  return table.format === 'amount' ? inUnit(value, unit, locale) : formatAmount(value, locale, 0)
}

export function RatioReportTable({
  t,
  locale,
  table,
  columns,
  currency,
  subject,
}: {
  t: TFunction
  locale: string
  table: RatioTable
  columns: StatementBundle[]
  currency: string
  subject: string
}) {
  if (table.rows.length === 0) return null
  const scale = table.format === 'amount' ? tableUnit(table.rows.flatMap((r) => r.values)) : 1
  const unit =
    table.format === 'percent'
      ? '%'
      : table.format === 'days'
        ? t('report.tables.days')
        : unitLabel(scale, currency, t)
  return (
    <div className="rpt-keep">
      <p className="rpt-caption">{t(`report.tables.${table.key}`, { subject })}</p>
      <div className="rpt-scroll">
      <table className="rpt-table">
        <thead>
          <tr>
            <th style={{ width: '24%' }}>
              {t('report.tables.ratios')}, {unit}
            </th>
            {columns.map((c, i) => (
              <RatioHead key={c.id} first={i === 0} latest={i === columns.length - 1} label={String(c.fiscal_year)} change={table.change} t={t} />
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row) => (
            <tr key={row.key}>
              <td style={{ fontWeight: 700 }}>{t(`report.ratioRows.${row.key}`)}</td>
              {row.values.map((value, i) => (
                <RatioCells
                  key={columns[i]?.id ?? i}
                  first={i === 0}
                  latest={i === columns.length - 1}
                  value={ratioValue(table, value, locale, scale)}
                  negative={value !== null && value < 0}
                  change={row.changes[i]}
                  kind={table.change}
                  tone={row.tones[i]}
                  locale={locale}
                  t={t}
                />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </div>
  )
}

/** 1 at the last digit shown: 0.1%, 0.1 pp, one day. */
const CHANGE_SCALE: Record<RatioChange, number> = { pct: 1000, pp: 1000, days: 1 }

/** «−4,0» (percentage points or days; the column head names the unit). */
function changeText(change: number, kind: RatioChange, locale: string): string {
  if (kind === 'pct') return formatSignedPercent(change, locale)
  const shown = kind === 'pp' ? change * 100 : change
  const text = formatAmount(Math.abs(shown), locale, kind === 'pp' ? 1 : 0)
  return Math.round(Math.abs(change) * CHANGE_SCALE[kind]) === 0 ? text : `${change > 0 ? '+' : '−'}${text}`
}

function RatioHead({
  first,
  latest,
  label,
  change,
  t,
}: {
  first: boolean
  latest: boolean
  label: string
  change: RatioChange
  t: TFunction
}) {
  return (
    <>
      <th className={latest ? 'is-latest' : ''}>{label}</th>
      {!first && <th className={latest ? 'is-latest' : ''} style={{ width: '11%' }}>{t(`report.tables.change.${change}`)}</th>}
    </>
  )
}

function RatioCells({
  first,
  latest,
  value,
  negative,
  change,
  kind,
  tone,
  locale,
  t,
}: {
  first: boolean
  latest: boolean
  value: string
  negative: boolean
  change: number | null
  kind: RatioChange
  tone: Tone
  locale: string
  t: TFunction
}) {
  const changeShown = change === null ? null : Math.round(Math.abs(change) * CHANGE_SCALE[kind])
  return (
    <>
      <td className={`rpt-num ${latest ? 'is-latest' : ''} ${negative ? 'is-neg' : ''}`}>{value}</td>
      {!first && (
        <td className={`rpt-num ${latest ? 'is-latest' : ''} ${change === null ? 'rpt-muted' : changeShown === 0 ? '' : toneClass(tone)}`}>
          {change === null ? t('report.nm') : changeText(change, kind, locale)}
        </td>
      )}
    </>
  )
}

// ---------------------------------------------------------------------------
// Group
// ---------------------------------------------------------------------------

const RANKINGS: { metric: MemberMetric; caption: string; head: string }[] = [
  { metric: 'revenue', caption: 'report.group.byRevenue', head: 'report.group.revenueIn' },
  { metric: 'netProfit', caption: 'report.group.byNetProfit', head: 'report.group.netProfitIn' },
  { metric: 'grossDebt', caption: 'report.group.byGrossDebt', head: 'report.group.grossDebtIn' },
  { metric: 'ltAssets', caption: 'report.group.byLtAssets', head: 'report.group.ltAssetsIn' },
]

export function GroupKeyCompanies({
  t,
  locale,
  members,
  currency,
  year,
  subjectId,
}: {
  t: TFunction
  locale: string
  members: MemberFigures[]
  currency: string
  year: number
  /** The company the report is about: ranked among its affiliates it would
   * only crowd them out, so it is left out — its share stays in the total. */
  subjectId: string
}) {
  return (
    <div className="rpt-grid-2">
      {RANKINGS.map(({ metric, caption, head }) => {
        const top = topMembers(members, metric, 5, subjectId)
        if (top.length === 0) return null
        return (
          <div key={metric} className="rpt-keep">
            <p className="rpt-caption">{t(caption)}</p>
            <div className="rpt-scroll">
            <table className="rpt-table">
              <thead>
                <tr>
                  <th>{t('report.group.company')}</th>
                  <th style={{ textAlign: 'left' }}>{t('report.group.regId')}</th>
                  <th>{t(head, { year, currency })}</th>
                  <th>{t('report.group.shareOfGroup')}</th>
                </tr>
              </thead>
              <tbody>
                {top.map((row) => (
                  <tr key={row.member.id}>
                    <td style={{ fontWeight: 700 }}>{row.member.name}</td>
                    <td className="rpt-muted">{row.member.registration_number || EM_DASH}</td>
                    <td className="rpt-num">
                      <Amount value={row.value} locale={locale} />
                    </td>
                    <td
                      className={`rpt-num ${row.share !== null && row.share < 0 ? 'is-neg' : ''}`}
                    >
                      {share(row.share, locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function GroupStructureTable({
  t,
  locale,
  members,
  currency,
  subjectId,
}: {
  t: TFunction
  locale: string
  members: MemberFigures[]
  currency: string
  subjectId: string
}) {
  const sorted = [...members].sort((a, b) => (b.revenue ?? -Infinity) - (a.revenue ?? -Infinity))
  const pct = (m: MemberFigures, metric: MemberMetric) => {
    const v = shareOf(members, metric, m)
    return <span className={v !== null && v < 0 ? 'is-neg' : ''}>{share(v, locale)}</span>
  }
  return (
    <table className="rpt-table">
      <thead>
        <tr>
          <th>{t('report.group.company')}</th>
          <th style={{ textAlign: 'left' }}>{t('report.group.regId')}</th>
          <th style={{ textAlign: 'left' }}>{t('report.group.lineOfBusiness')}</th>
          <th>{t('report.group.shareRevenue')}</th>
          <th>{t('report.group.netProfit', { currency })}</th>
          <th>{t('report.group.shareAssets')}</th>
          <th>{t('report.group.shareEquity')}</th>
          <th>{t('report.group.shareDebt')}</th>
        </tr>
      </thead>
      <tbody>
        {sorted.map((m) => (
          <tr key={m.id} className={m.id === subjectId ? 'is-grand' : ''}>
            <td style={{ fontWeight: 700 }}>{m.name}</td>
            <td className="rpt-muted">{m.registration_number || EM_DASH}</td>
            <td>{m.industry ?? EM_DASH}</td>
            <td className="rpt-num">{pct(m, 'revenue')}</td>
            <td className="rpt-num">
              <Amount value={m.netProfit} locale={locale} />
            </td>
            <td className="rpt-num">{pct(m, 'totalAssets')}</td>
            <td className="rpt-num">{pct(m, 'equity')}</td>
            <td className="rpt-num">{pct(m, 'grossDebt')}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
