/**
 * The risk report's content — one component for both faces of the report:
 * `variant="print"` inside the A4 sheet of ReportPage, `variant="screen"`
 * as the online report on the company card. The sections, their order and
 * their styling (report.css) are the same; on screen the bullets drill into
 * the tab they are about and the charts are responsive.
 */

import { useState } from 'react'
import type { ReactNode } from 'react'
import { Trans } from 'react-i18next'
import type { TFunction } from 'i18next'

import { BrandMark, Button } from '../../../components/ui'
import { BRAND } from '../../../lib/brand'
import {
  EM_DASH,
  formatAmount,
  formatCompact,
  formatPercent,
  formatRatio,
  formatSignedPercent,
  formatDate,
} from '../../../lib/format'
import { colorForScore, placeScore } from '../../../lib/ratingScale'
import { statementPeriodLabel } from '../types'
import type { StatementBundle } from '../types'
import { hasPersistentNegativeCfo } from '../financials/cashflow'
import { RISK_ROWS, buildRiskPeriods } from '../financials/risk'
import { buildFactorBullets } from '../rating/chips'
import type { FactorBullet } from '../rating/chips'
import { bandText, scaleLabel } from './bandText'
import type { Commentary, CommentaryParagraph, CommentarySentence, ValueFormat } from './commentary'
import { DynamicCharts } from './DynamicCharts'
import type { KeyFigure } from './model'
import { formatNarrativeParams } from './narrativeParams'
import { ReportGroupSection } from './ReportGroupSection'
import { PaymentExperience, ReportProvenance, ReportSummary } from './ReportSummary'
import {
  GroupKeyCompanies,
  GroupStructureTable,
  RatioReportTable,
  StatementReportTable,
} from './ReportTables'
import type { RiskReportData } from './useRiskReport'

interface RiskReportBodyProps {
  report: RiskReportData & { entity: NonNullable<RiskReportData['entity']> }
  t: TFunction
  locale: string
  variant: 'print' | 'screen'
  /** Screen only: a conclusion bullet was clicked (narrative key). */
  onNarrative?: (key: string) => void
  /** Screen only: a rating-factor bullet was clicked. */
  onFactor?: () => void
}

export function RiskReportBody({ report, t, locale, variant, onNarrative, onFactor }: RiskReportBodyProps) {
  const {
    entity,
    latest,
    latestYear,
    stale,
    latestAssessment,
    score,
    owners,
    affiliates,
    figures,
    narrative,
    company,
    showGroupTables,
    members,
    baseCurrency,
    currency,
    bsCompany,
    plCompany,
    bsGroup,
    plGroup,
    groupSeries,
    otherCurrencyMembers,
    commentary,
    ratiosCompany,
    ratiosGroup,
    companyAllShown,
    riskPeriods,
    cashFlowColumns,
    displayCurrency,
    fxFootnotes,
  } = report
  const [full, setFull] = useState(false)
  const rating = latestAssessment?.calculation_trace?.rating ?? null
  const bullets = rating ? buildFactorBullets(rating.components, t, locale) : []
  const money = (v: number | null) =>
    v === null ? EM_DASH : `${formatCompact(v, locale, 2)} ${currency}`

  return (
    <>
                  {/* 0. What a decider asks first ------------------------------ */}
                  <ReportSummary report={report} t={t} locale={locale} />

                  {/* 2. Key figures -------------------------------------------- */}
                  {latest && (
                    <section className="rpt-section">
                      <h2 className="rpt-h2">
                        {t('report.sections2.keyFigures', { year: latest.fiscal_year })}
                      </h2>
                      <div className="rpt-kf">
                        {figures.map((f) => (
                          <KeyFigureCard
                            key={f.key}
                            figure={f}
                            t={t}
                            locale={locale}
                            money={money}
                          />
                        ))}
                      </div>
                    </section>
                  )}

                  {companyAllShown.length >= 2 && (
                    <section className="rpt-section rpt-keep">
                      <h2 className="rpt-h2">{t('report.sections.dynamicGraphs')}</h2>
                      <DynamicCharts
                        statements={companyAllShown}
                        variant={variant}
                        t={t}
                        locale={locale}
                        currency={currency}
                      />
                      <p className="rpt-note">{t('report.charts2.note')}</p>
                    </section>
                  )}

                  {/* 3. Conclusion + overall assessment ------------------------ */}
                  <section className="rpt-section">
                    <h2 className="rpt-h2">{t('report.sections.conclusion')}</h2>
                    <div className="rpt-overall">
                      <p style={{ margin: 0 }}>
                        {latestAssessment?.source === 'manual'
                          ? t('report.manualRating', { grade: latestAssessment.rating_grade })
                          : latestAssessment && score !== null && latestAssessment.suggested_limit !== null
                            ? overallText(
                                t,
                                locale,
                                score,
                                bullets,
                                Number(latestAssessment.suggested_limit),
                                latestAssessment.limit_currency ?? '',
                              )
                            : t('report.noAssessment')}
                      </p>
                    </div>
                    {narrative.length > 0 && (
                      <ul className="rpt-bullets">
                        {narrative.map((bullet) => (
                          <li key={bullet.key}>
                            <Clickable onClick={onNarrative ? () => onNarrative(bullet.key) : undefined}>
                              {t(
                                `report.narrative.${bullet.key}`,
                                formatNarrativeParams(bullet, t, locale),
                              )}
                            </Clickable>
                          </li>
                        ))}
                        {stale && latestYear !== null && (
                          <li>{t('report.freshness.conclusion', { year: latestYear })}</li>
                        )}
                      </ul>
                    )}
                  </section>

                  {/* What the score is made of --------------------------------- */}
                  {bullets.length > 0 && (
                    <section className="rpt-section rpt-keep">
                      <h2 className="rpt-h2">{t('report.factors.title')}</h2>
                      <FactorBars bullets={bullets} onClick={onFactor} />
                      <p className="rpt-note">{t('report.factors.note')}</p>
                    </section>
                  )}

                  {/* How it pays US: overdue accounts and claims on our policies. */}
                  <PaymentExperience entityId={entity.id} t={t} locale={locale} />

                  {/* 1. General information ---------------------------------- */}
                  <section className="rpt-section">
                    <h2 className="rpt-h2">{t('report.sections2.generalInfo')}</h2>
                      <table className="rpt-kv">
                        <tbody>
                          <Kv label={t('report.general.companyName')} strong>
                            {entity.name}
                          </Kv>
                          {entity.legal_form && (
                            <Kv label={t('report.general.legalForm')}>{entity.legal_form}</Kv>
                          )}
                          <Kv label={t('report.general.registrationDate')} strong>
                            {entity.founded_date ? formatDate(entity.founded_date, locale) : EM_DASH}
                          </Kv>
                          <Kv label={t('report.general.owners')}>
                            {owners.length > 0
                              ? owners.map((o) => ownerText(o, locale)).join('; ')
                              : EM_DASH}
                          </Kv>
                          <Kv label={t('report.registrationId')}>
                            {entity.registration_number ?? EM_DASH}
                          </Kv>
                          <Kv label={t('report.general.address')}>{entity.address ?? EM_DASH}</Kv>
                          {entity.website && (
                            <Kv label={t('report.general.website')}>{entity.website}</Kv>
                          )}
                          <Kv label={t('report.general.affiliatedCompanies')}>
                            {affiliates ?? EM_DASH}
                          </Kv>
                          <tr>
                            <td>{t('report.general.limitBasis')}</td>
                            <td>
                              {latestAssessment?.source === 'manual'
                                ? t('report.manualRating', { grade: latestAssessment.rating_grade })
                                : latestAssessment && score !== null && latestAssessment.suggested_limit !== null
                                  ? limitBasisText(
                                      t,
                                      locale,
                                      score,
                                      Number(latestAssessment.suggested_limit),
                                      latestAssessment.limit_currency ?? '',
                                      latest,
                                    )
                                  : t('report.noAssessment')}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    {stale && latestYear !== null && (
                      <div className="rpt-freshness">
                        <strong>{t('report.freshness.label')}</strong>{' '}
                        {t('report.freshness.stale', { year: latestYear })}
                      </div>
                    )}
                  </section>

                  {/* On the card the detail opens on request: the tab starts
                      with the answer, not with a 4,600 px document. */}
                  {variant === 'screen' && (
                    <p className="rpt-more">
                      <Button variant="secondary" size="sm" aria-expanded={full} onClick={() => setFull(!full)}>
                        {t(full ? 'report.collapse' : 'report.expand')}
                      </Button>
                    </p>
                  )}
                  {(full || variant === 'print') && (<>
                  {company.length === 0 ? (
                    <p className="rpt-note" style={{ marginTop: 16 }}>
                      {t('report.noStatements')}
                    </p>
                  ) : (
                    <>
                      {/* 4. Group: key companies ------------------------------- */}
                      {showGroupTables && (
                        <section className="rpt-section">
                          <h2 className="rpt-h2">{t('report.sections2.groupKeyCompanies')}</h2>
                          <GroupKeyCompanies
                            t={t}
                            locale={locale}
                            members={members}
                            currency={baseCurrency}
                            year={latestYear}
                            subjectId={entity.id}
                          />
                        </section>
                      )}

                      {/* 5. Balance sheet ---------------------------------------- */}
                      <section className="rpt-section">
                        <h2 className="rpt-h2">{t('report.sections.balanceSheet')}</h2>
                        <p className="rpt-caption">
                          {t('report.tables.bsCompany', { to: latestYear })}
                        </p>
                        <div className="rpt-scroll"><StatementReportTable
                          t={t}
                          locale={locale}
                          columns={company}
                          rows={bsCompany}
                          currency={currency}
                          kind="bs"
                        /></div>
                        {groupSeries.length > 0 && (
                          <>
                            <p className="rpt-caption">
                              {t('report.tables.bsGroup', { to: latestYear })}
                            </p>
                            <div className="rpt-scroll"><StatementReportTable
                              t={t}
                              locale={locale}
                              columns={groupSeries}
                              rows={bsGroup}
                              currency={currency}
                              kind="bs"
                            /></div>
                            <GroupNote
                              t={t}
                              currency={baseCurrency}
                              otherCurrency={otherCurrencyMembers}
                            />
                          </>
                        )}
                        <CommentaryList
                          paragraphs={commentary.balanceSheet}
                          t={t}
                          locale={locale}
                          currency={currency}
                        />
                      </section>

                      {/* 6. Profit & loss ---------------------------------------- */}
                      <section className="rpt-section">
                        <h2 className="rpt-h2">{t('report.sections.pnl')}</h2>
                        <p className="rpt-caption">
                          {t('report.tables.plCompany', { to: latestYear })}
                        </p>
                        <div className="rpt-scroll"><StatementReportTable
                          t={t}
                          locale={locale}
                          columns={company}
                          rows={plCompany}
                          currency={currency}
                          kind="pl"
                        /></div>
                        {groupSeries.length > 0 && (
                          <>
                            <p className="rpt-caption">
                              {t('report.tables.plGroup', { to: latestYear })}
                            </p>
                            <div className="rpt-scroll"><StatementReportTable
                              t={t}
                              locale={locale}
                              columns={groupSeries}
                              rows={plGroup}
                              currency={currency}
                              kind="pl"
                            /></div>
                          </>
                        )}
                        <CommentaryList
                          paragraphs={commentary.pnl}
                          t={t}
                          locale={locale}
                          currency={currency}
                        />
                      </section>

                      {/* 7. Ratios, dynamics, risk summary ------------------------ */}
                      <section className="rpt-section">
                        <h2 className="rpt-h2">{t('report.sections.ratios')}</h2>
                        {ratiosCompany.map((table) => (
                          <RatioReportTable
                            key={`c-${table.key}`}
                            t={t}
                            locale={locale}
                            table={table}
                            columns={company}
                            currency={currency}
                            subject={entity.name}
                          />
                        ))}
                        {groupSeries.length > 0 &&
                          ratiosGroup.map((table) => (
                            <RatioReportTable
                              key={`g-${table.key}`}
                              t={t}
                              locale={locale}
                              table={table}
                              columns={groupSeries}
                              currency={currency}
                              subject={t('report.tables.combined')}
                            />
                          ))}
                      </section>

                      {commentary.ratios.length > 0 && (
                        <section className="rpt-section">
                          <CommentaryList
                            paragraphs={commentary.ratios}
                            t={t}
                            locale={locale}
                            currency={currency}
                          />
                        </section>
                      )}

                      <RiskSummary
                        t={t}
                        latestRisk={riskPeriods[riskPeriods.length - 1] ?? null}
                        negativeCfo={hasPersistentNegativeCfo(cashFlowColumns)}
                      />
                    </>
                  )}

                  <ReportGroupSection entityId={entity.id} t={t} locale={locale} />

                  {/* 8. Glossary ----------------------------------------------- */}
                  <section className="rpt-section">
                    <h2 className="rpt-h2">{t('report.sections2.glossary')}</h2>
                    <Glossary t={t} />
                  </section>

                  {/* 9. Group structure ---------------------------------------- */}
                  {showGroupTables && (
                    <section className="rpt-section">
                      <h2 className="rpt-h2">{t('report.sections2.groupStructure')}</h2>
                      <div className="rpt-scroll"><GroupStructureTable
                        t={t}
                        locale={locale}
                        members={members}
                        currency={baseCurrency}
                        subjectId={entity.id}
                      /></div>
                    </section>
                  )}

                  {displayCurrency !== 'original' && fxFootnotes.length > 0 && (
                    <p className="rpt-note">
                      {t('fin.fx.growthFootnote')} {t('report.fxFootnote')}:{' '}
                      {fxFootnotes
                        .map(
                          (f) =>
                            `${statementPeriodLabel(f.statement)}: ${f.rates
                              .map(
                                (r) =>
                                  `${r.currency_code} = ${formatAmount(r.rate_to_uzs, locale, 2)} UZS (${r.rate_date})`,
                              )
                              .join(', ')}`,
                        )
                        .join('; ')}
                    </p>
                  )}

                  <ReportProvenance report={report} t={t} locale={locale} />
                  </>)}

                  <div className="rpt-disclaimer rpt-keep">
                    {t('report.disclaimer', { company: BRAND.copyright })}
                  </div>

                  {BRAND.legalEntities.length > 0 && (
                  <div className="rpt-legal">
                    {BRAND.legalEntities.map((le) => (
                      <div key={le.name}>
                        <strong>{le.name}</strong>
                        {le.lines.map((line) => (
                          <div key={line}>{line}</div>
                        ))}
                      </div>
                    ))}
                  </div>
                  )}

    </>
  )
}

// ---------------------------------------------------------------------------
// Header and print page rules
// ---------------------------------------------------------------------------

/** The slim line every page starts with. */
export function RunningHeader({ t, name, date }: { t: TFunction; name: string; date: string }) {
  return (
    <div className="rpt-run">
      <BrandMark size="sm" />
      <span>
        <strong>{name}</strong> · {t('report.title')} · {date}
      </span>
    </div>
  )
}

/** Whose report it is, once, on the first page. */
export function ReportCover({
  t,
  name,
  facts,
}: {
  t: TFunction
  name: string
  /** Country, industry, registration number — what is known. */
  facts: (string | null)[]
}) {
  return (
    <header className="rpt-cover">
      <p className="rpt-cover-title">{t('report.title')}</p>
      <h1>{name}</h1>
      <p>{facts.filter(Boolean).join(' · ')}</p>
    </header>
  )
}

// ---------------------------------------------------------------------------
// General information
// ---------------------------------------------------------------------------

function Kv({
  label,
  children,
  strong = false,
}: {
  label: string
  children: ReactNode
  strong?: boolean
}) {
  return (
    <tr className={strong ? 'is-strong' : ''}>
      <td>{label}</td>
      <td>{children}</td>
    </tr>
  )
}

function ownerText(o: { parent_name: string; ownership_pct: number | null }, locale: string) {
  return o.ownership_pct === null
    ? o.parent_name
    : `${o.parent_name} (${formatAmount(Number(o.ownership_pct), locale, 2)}%)`
}

function limitBasisText(
  t: TFunction,
  locale: string,
  score: number,
  limit: number,
  limitCurrency: string,
  base: StatementBundle | null,
): string {
  const band = bandText(t, score)
  const shownScore = formatAmount(score, locale, 0)
  const revenue = base?.income_statements?.revenue ?? null
  // The ratios mean something only in the limit's own currency.
  if (!base || base.currency_code !== limitCurrency || !limit || !revenue || revenue <= 0) {
    return t('report.limitBasis.ratingOnly', { score: shownScore, band })
  }
  const revenuePct = formatPercent(limit / revenue, locale, 2)
  const equity = base.balance_sheets?.total_equity ?? null
  if (!equity || equity <= 0) {
    return t('report.limitBasis.revenueOnly', {
      score: shownScore,
      band,
      revenuePct,
      year: base.fiscal_year,
    })
  }
  return t('report.limitBasis.full', {
    score: shownScore,
    band,
    revenuePct,
    equityPct: formatPercent(limit / equity, locale, 1),
    year: base.fiscal_year,
  })
}

function overallText(
  t: TFunction,
  locale: string,
  score: number,
  bullets: FactorBullet[],
  limit: number,
  limitCurrency: string,
): string {
  const placement = placeScore(score)
  const shownScore = formatAmount(score, locale, 0)
  const parts = [
    placement.kind === 'in'
      ? t('report.overall.rating', {
          score: shownScore,
          band: scaleLabel(t, placement.point),
          point: placement.point,
        })
      : t('report.overall.ratingBetween', {
          score: shownScore,
          lower: scaleLabel(t, placement.lower),
          lowerPoint: placement.lower,
          upper: scaleLabel(t, placement.upper),
          upperPoint: placement.upper,
        }),
  ]
  // bullets are best-first: strengths from the front, weaknesses from the back
  const factorNames = (list: FactorBullet[]) =>
    list.slice(0, 3).map((b) => t(`rating.factors.${b.factor}`))
  const strengths = factorNames(bullets.filter((b) => b.tone === 'strength'))
  const weaknesses = factorNames(bullets.filter((b) => b.tone === 'weakness').reverse())
  if (strengths.length) parts.push(t('report.overall.strengths', { list: strengths.join(', ') }))
  if (weaknesses.length) parts.push(t('report.overall.weaknesses', { list: weaknesses.join(', ') }))
  parts.push(
    limit > 0
      ? t('report.overall.limit', { amount: `${formatAmount(limit, locale, 0)} ${limitCurrency}` })
      : t('report.overall.noLimit'),
  )
  return parts.join(' ')
}

/** Every factor on the score's own 0–100 scale: a longer bar is more risk. */
function FactorBars({ bullets, onClick }: { bullets: FactorBullet[]; onClick?: () => void }) {
  return (
    <div>
      {[...bullets].sort((a, b) => b.risk - a.risk).map((b) => (
        <div key={b.factor} className="rpt-factor">
          <span>
            <Clickable onClick={onClick}>
              <strong>{b.name}</strong>&nbsp;<span className="rpt-muted">{b.reading}</span>
            </Clickable>
          </span>
          <span>
            <i style={{ width: `${Math.max(2, Math.min(100, b.risk))}%`, background: colorForScore(b.risk) }} />
          </span>
        </div>
      ))}
    </div>
  )
}

/** On screen a bullet drills into the tab it is about; in print it is text. */
function Clickable({ onClick, children }: { onClick?: () => void; children: ReactNode }) {
  if (!onClick) return <>{children}</>
  return (
    <button type="button" onClick={onClick} className="rpt-link">
      {children}
    </button>
  )
}

// ---------------------------------------------------------------------------
// Key figures
// ---------------------------------------------------------------------------

function KeyFigureCard({
  figure,
  t,
  locale,
  money,
}: {
  figure: KeyFigure
  t: TFunction
  locale: string
  money: (v: number | null) => string
}) {
  const show = (v: number | null) =>
    v === null
      ? EM_DASH
      : figure.format === 'amount'
        ? money(v)
        : figure.format === 'percent'
          ? formatPercent(v, locale, 2)
          : `${formatRatio(v, locale)}x`

  const change = figure.change
  // No sign on a change that shows as zero (+0,00x / −0,00 pp is noise).
  const sign = (v: number, places: number) =>
    Math.round(Math.abs(v) * 10 ** places) === 0 ? '' : v > 0 ? '+' : '−'
  const changeText =
    figure.unchanged
      ? ''
      : change === null
      ? figure.previous !== null
        ? t('report.nm')
        : ''
      : change.kind === 'pct'
        ? formatSignedPercent(change.value, locale)
        : change.kind === 'pp'
          ? `${sign(change.value, 4)}${formatAmount(Math.abs(change.value * 100), locale, 2)} ${t('report.pp')}`
          : `${sign(change.value, 2)}${formatRatio(Math.abs(change.value), locale)}x`
  const toneClass = figure.tone === 'pos' ? 'is-pos' : figure.tone === 'neg' ? 'is-neg' : ''

  return (
    <div>
      <div className="rpt-kf-label">{t(`report.keyFigureLabels.${figure.key}`)}</div>
      <div className={`rpt-kf-value ${figure.value !== null && figure.value < 0 ? 'is-neg' : ''}`}>
        {show(figure.value)}
      </div>
      {figure.previousYear !== null && (
        <div className="rpt-kf-sub">
          {figure.previousYear}: {show(figure.previous)}
          {figure.unchanged ? (
            // Zero at the precision shown: words, neutral, no arrow.
            <span className="rpt-muted rpt-kf-flat">{t('report.unchanged')}</span>
          ) : (
            changeText && (
              <b className={toneClass}>
                {changeText}
                {figure.trend && ` ${figure.trend === 'up' ? '▲' : '▼'}`}
              </b>
            )
          )}
        </div>
      )}
      <YearBars history={figure.history} />
    </div>
  )
}

/** The years behind a key figure: bars from zero, the latest in full colour,
 * a loss below the line. */
function YearBars({ history }: { history: KeyFigure['history'] }) {
  const values = history.map((h) => h.value ?? 0)
  if (history.filter((h) => h.value !== null).length < 2) return null
  const top = Math.max(0, ...values)
  const bottom = Math.min(0, ...values)
  const span = top - bottom || 1
  const slot = 100 / history.length
  const y = (v: number) => ((top - v) / span) * 40
  return (
    <>
      <svg className="rpt-spark" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden>
        {history.map((h, i) => {
          if (h.value === null) return null
          const latest = i === history.length - 1
          const color = h.value < 0 ? 'neg-500' : 'accent-500'
          return (
            <rect
              key={h.year}
              x={i * slot + slot * 0.2}
              width={slot * 0.6}
              y={y(Math.max(h.value, 0))}
              height={Math.max(0.8, Math.abs(y(h.value) - y(0)))}
              fill={`var(--color-${color})`}
              opacity={latest ? 1 : 0.35}
            />
          )
        })}
      </svg>
      <div className="rpt-spark-years">
        {history.map((h) => (
          <span key={h.year}>{h.year}</span>
        ))}
      </div>
    </>
  )
}

// ---------------------------------------------------------------------------
// Commentary
// ---------------------------------------------------------------------------

function formatValue(
  format: ValueFormat,
  value: number | null,
  t: TFunction,
  locale: string,
  currency: string,
): string {
  if (value === null) return EM_DASH
  switch (format) {
    case 'amount':
      return `${formatCompact(value, locale, 2)} ${currency}`
    case 'percent':
      return formatPercent(value, locale, 2)
    case 'ratio':
      return `${formatRatio(value, locale)}x`
    case 'days':
      return `${formatAmount(value, locale, 0)} ${t('report.tables.days')}`
  }
}

/** A margin moves by points, a period by days, the rest by per cent. */
function moveText(c: Extract<Commentary, { kind: 'change' }>, t: TFunction, locale: string): string {
  switch (c.unit) {
    case 'pct':
      return formatPercent(c.by, locale, 1)
    case 'pp':
      return `${formatAmount(c.by * 100, locale, 1)} ${t('report.pp')}`
    case 'days':
      return `${formatAmount(c.by, locale, 0)} ${t('report.tables.daysShort')}`
  }
}

function Sentence({
  s,
  t,
  locale,
  currency,
}: {
  s: CommentarySentence
  t: TFunction
  locale: string
  currency: string
}) {
  const values = {
    subject: t(`report.commentary.subjects.${s.metric}.${s.subject}`),
    from: formatValue(s.format, s.from, t, locale, currency),
    to: formatValue(s.format, s.to, t, locale, currency),
  }
  const c = s.commentary
  if (c.kind !== 'change') return <>{t(`report.commentary.${c.kind}`, values)}</>
  const move =
    c.move === 'up' || c.move === 'down'
      ? t(`report.commentary.moves.${c.move}.${c.strength}`)
      : t(`report.commentary.moves.${c.move}`)
  const tone = s.tone === 'pos' ? 'is-pos' : s.tone === 'neg' ? 'is-neg' : ''
  return (
    <Trans
      t={t}
      i18nKey="report.commentary.change"
      values={{ ...values, move, pct: moveText(c, t, locale) }}
      components={{ hl: <span className={`rpt-hl ${tone}`} /> }}
    />
  )
}

function CommentaryList({
  paragraphs,
  t,
  locale,
  currency,
}: {
  paragraphs: CommentaryParagraph[]
  t: TFunction
  locale: string
  currency: string
}) {
  if (paragraphs.length === 0) return null
  return (
    <ul className="rpt-bullets" style={{ marginTop: 8 }}>
      {paragraphs.map((p) => (
        <li key={p.metric}>
          {p.sentences.map((s, i) => (
            <span key={s.subject}>
              {i > 0 && ' '}
              <Sentence s={s} t={t} locale={locale} currency={currency} />
            </span>
          ))}
        </li>
      ))}
    </ul>
  )
}

function GroupNote({
  t,
  currency,
  otherCurrency,
}: {
  t: TFunction
  currency: string
  otherCurrency: number
}) {
  return (
    <p className="rpt-note">
      {t('report.group.combinedNote', { currency })}
      {otherCurrency > 0 && ` ${t('report.group.otherCurrency', { count: otherCurrency })}`}
    </p>
  )
}

// ---------------------------------------------------------------------------
// Risk summary and glossary
// ---------------------------------------------------------------------------

function RiskSummary({
  t,
  latestRisk,
  negativeCfo,
}: {
  t: TFunction
  latestRisk: ReturnType<typeof buildRiskPeriods>[number] | null
  negativeCfo: boolean
}) {
  if (!latestRisk) return null
  const breached = RISK_ROWS.filter((row) => latestRisk.breaches[row.key])
  return (
    <section className="rpt-section rpt-keep">
      <h2 className="rpt-h2">{t('report.sections.riskSummary')}</h2>
      <ul className="rpt-bullets">
        {latestRisk.zBand && (
          <li>
            {t('report.risk.zZone')}: <strong>{t(`fin.risk.bands.${latestRisk.zBand}`)}</strong>
          </li>
        )}
        <li>
          {breached.length
            ? `${t('report.risk.breaches')}: ${breached.map((row) => t(`fin.risk.rows.${row.key}`)).join(', ')}`
            : t('report.risk.noBreaches')}
        </li>
        {negativeCfo && <li className="is-weakness">{t('report.risk.negativeCfo')}</li>}
      </ul>
    </section>
  )
}

/** Only terms the report prints without spelling them out. */
const GLOSSARY_KEYS = [
  'ebit',
  'cfo',
  'fcf',
  'nwc',
  'dio',
  'dso',
  'dpo',
  'ccc',
  'de',
  'ltst',
  'pp',
  'nm',
  'kmbt',
] as const

function Glossary({ t }: { t: TFunction }) {
  const half = Math.ceil(GLOSSARY_KEYS.length / 2)
  const column = (keys: readonly string[]) => (
    <dl>
      {keys.map((key) => (
        <GlossaryRow
          key={key}
          term={t(`report.glossaryTerms.${key}.term`)}
          definition={t(`report.glossaryTerms.${key}.definition`)}
        />
      ))}
    </dl>
  )
  return (
    <div className="rpt-glossary">
      {column(GLOSSARY_KEYS.slice(0, half))}
      {column(GLOSSARY_KEYS.slice(half))}
    </div>
  )
}

function GlossaryRow({ term, definition }: { term: string; definition: string }) {
  return (
    <>
      <dt>{term}</dt>
      <dd>{definition}</dd>
    </>
  )
}
