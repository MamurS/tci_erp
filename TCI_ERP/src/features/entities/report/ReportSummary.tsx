/**
 * The first thing the risk report says (audit 2026-12): the grade, the limit
 * and what we already carry; what speaks against and for the buyer; how it
 * pays US — our own overdue accounts and claims; the country, the sector and
 * the sanctions screening. Everything a decider asks before the statements.
 * Internal: it names our policies and other policyholders' experience.
 */

import type { ReactNode } from 'react'
import type { TFunction } from 'i18next'

import { gradeBadgeTone } from '../../../components/ui'
import { EM_DASH, formatAmount, formatCompact, formatDate } from '../../../lib/format'
import { useUzsRates } from '../../declarations/api'
import { convertAtLatest, latestUzsRate } from '../../limits/authority'
import { useBuyerRecord } from '../../limits/useBuyerRecord'
import type { BuyerRecord } from '../../limits/useBuyerRecord'
import { useStaffDirectory } from '../../data/api'
import { useDecisionRisk } from '../../risk/integrationHooks'
import { countryRiskActive } from '../../risk/integration'
import { useEntitySanctionsStatus } from '../../sanctions/api'
import { gradePlace, numberOf, numberText } from '../../../lib/gradeScore'
import { clampScore, scaleStretches } from '../../../lib/ratingScale'
import { refName } from '../api'
import { ScoreChangeNote } from '../rating/ScoreChangeNote'
import { bandText } from './bandText'
import type { StatementBundle } from '../types'
import type { RiskReportData } from './useRiskReport'

interface Props {
  report: RiskReportData & { entity: NonNullable<RiskReportData['entity']> }
  t: TFunction
  locale: string
}

/** «≈ 150 тыс. USD», with the day of the rate behind it; null without one. */
function useUsd(currencies: readonly string[]) {
  const wanted = currencies.filter((c) => c && c !== 'USD')
  const { data } = useUzsRates(['USD', ...wanted])
  const today = new Date().toISOString().slice(0, 10)
  return {
    usd: (amount: number, from: string): number | null =>
      from === 'USD' ? null : convertAtLatest(amount, from, 'USD', data ?? [], today),
    /** The oldest of the latest rates used: how fresh the equivalent is. */
    asOf: (data ?? [])
      .filter((r) => latestUzsRate(data ?? [], r.currency_code, today) !== null && r.rate_date <= today)
      .reduce<Map<string, string>>((m, r) => {
        if (r.rate_date > (m.get(r.currency_code) ?? '')) m.set(r.currency_code, r.rate_date)
        return m
      }, new Map()),
  }
}

/** `onCard`: the card's own band names the grade and the limits already. */
export function ReportSummary({ report, t, locale, onCard = false }: Props & { onCard?: boolean }) {
  const { entity, latestAssessment: a, score, latest, exposureUzs } = report
  const record = useBuyerRecord(entity.id)
  const { ctx, oecdImported } = useDecisionRisk(entity.id)
  const sanctions = useEntitySanctionsStatus(entity.id)
  const limit = a?.suggested_limit == null ? null : Number(a.suggested_limit)
  const limitCcy = a?.limit_currency ?? ''
  const { usd, asOf } = useUsd([limitCcy, 'UZS'])
  const approx = (amount: number, from: string) => {
    const v = usd(amount, from)
    return v === null ? null : `≈ ${formatCompact(v, locale, 1)} USD`
  }
  const limitUsd = limit === null ? null : approx(limit, limitCcy)
  const exposure = Number(exposureUzs ?? 0)
  const exposureUsd = exposure > 0 ? approx(exposure, 'UZS') : null
  const oldest = [...asOf.values()].sort()[0]
  const against = record.points.filter((p) => p.side === 'against')
  const pro = record.points.filter((p) => p.side === 'for')
  const ready = !record.loading && !record.failed

  return (
    <section className="rpt-section" data-report-summary>
      <h2 className="rpt-h2">{t('report.summary.title')}</h2>
      {!onCard && <div className="rpt-sum">
        <div className={`rpt-grade ${a ? gradeBadgeTone(a.rating_grade) : ''}`}>
          <span className="rpt-grade-letter">{a?.rating_grade ?? EM_DASH}</span>
          <div className="min-w-0">
            <div className="rpt-kf-label">{t('report.general.creditRating')}</div>
            {a && (
              <div className="rpt-kf-value">
                {t(`rating.grades.${a.rating_grade}.name`)} · {numberText(numberOf(a) ?? gradePlace(a.rating_grade))}
              </div>
            )}
            <div className="rpt-kf-sub">
              {a ? t(`rating.grades.${a.rating_grade}.risk`) : t('report.noAssessment')}
            </div>
            {a && (
              <div className="rpt-kf-sub">
                {t(a.confirmed_at ? 'report.summary.confirmed' : 'report.summary.calculated', {
                  date: formatDate(a.confirmed_at ?? a.created_at, locale),
                })}
              </div>
            )}
          </div>
        </div>
        <div>
          <div className="rpt-kf-label">{t('report.general.recommendedLimit')}</div>
          <div className="rpt-kf-value">
            {limit === null ? EM_DASH : `${formatCompact(limit, locale, 1)} ${limitCcy}`}
          </div>
          <div className="rpt-kf-sub">
            {limit === null
              ? t('report.summary.noLimit')
              : limit === 0
              ? t('report.overall.noLimit')
              : [`${formatAmount(limit, locale, 0)} ${limitCcy}`, limitUsd].filter(Boolean).join(' · ')}
          </div>
        </div>
        <div>
          <div className="rpt-kf-label">{t('report.general.approvedExposure')}</div>
          <div className="rpt-kf-value">
            {exposure > 0 ? `${formatCompact(exposure, locale, 1)} UZS` : t('report.summary.none')}
          </div>
          <div className="rpt-kf-sub">
            {[
              t('limits.dossier.exposurePolicies', { count: record.exposure?.policies_count ?? 0 }),
              exposureUsd,
              record.exposure?.missing_rates
                ? t('limits.dossier.exposureMissing', { count: record.exposure.missing_rates })
                : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </div>
        </div>
      </div>}

      {!onCard && score !== null && (
        <ScoreScale score={score} previousScore={report.previousAssessment?.rating_score ?? null} t={t} locale={locale} />
      )}

      {record.failed && <p className="rpt-note is-neg">{t('limits.dossier.failed')}</p>}
      {ready && (
        <div className="rpt-sum-points">
          {[
            { key: 'against', rows: against, tone: 'is-weakness', head: 'is-neg', empty: 'noAgainst' },
            { key: 'for', rows: pro, tone: 'is-strength', head: 'is-pos', empty: 'noFor' },
          ].map((side) => (
            <div
              key={side.key}
              className={`rpt-points ${against.length === 0 || pro.length === 0 ? 'is-alone' : ''} ${side.rows.length === 0 ? 'is-empty' : ''}`}
            >
              <h3 className={side.head}>{t(`limits.dossier.${side.key}`)}</h3>
              {side.rows.length === 0 ? (
                <span className="rpt-muted">{t(`limits.dossier.${side.empty}`)}</span>
              ) : (
                <ul className="rpt-bullets">
                  {side.rows.map((p) => (
                    <li key={p.key} className={side.tone}>
                      {t(`limits.dossier.points.${p.key}`, p.params)}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}

      <dl className="rpt-facts">
          <Fact label={t('report.summary.payments')}>
            {ready ? <PaymentLine record={record} t={t} /> : EM_DASH}
          </Fact>
          <Fact label={t('risk.decision.country')}>
            {[
              refName(entity.countries, locale) || EM_DASH,
              ctx && countryRiskActive(ctx, oecdImported)
                ? ctx.country_category === null
                  ? t('report.summary.unclassified')
                  : t(`report.summary.category.${ctx.country_source ?? 'oecd'}`, { category: ctx.country_category })
                : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Fact>
          <Fact label={t('risk.decision.sector')}>
            {[
              refName(entity.industries, locale) || EM_DASH,
              ctx?.sector_grade
                ? t('report.summary.sectorGrade', { grade: ctx.sector_grade })
                : t('risk.decision.sectorNotGraded'),
              ctx?.sector_outlook ? t(`risk.outlook.${ctx.sector_outlook}`) : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Fact>
          <Fact label={t('sanctions.column')}>
            {sanctions ? (
              <span className={['sanctioned', 'country', 'possible_match'].includes(sanctions.status) ? 'is-neg' : ''}>
                {t(`sanctions.status.label.${sanctions.status}`)}
                {sanctions.last_screened_at &&
                  ` · ${t('report.summary.screened', { date: formatDate(sanctions.last_screened_at, locale) })}`}
              </span>
            ) : (
              EM_DASH
            )}
          </Fact>
          <Fact label={t('report.general.latestStatements')}>
            {latest ? <span className={report.stale ? 'is-neg' : ''}>{statementBasis(latest, t)}</span> : EM_DASH}
            {report.stale && <span className="is-neg"> – {t('report.general.olderThanYear')}</span>}
          </Fact>
      </dl>
      {oldest && (limitUsd || exposureUsd) && (
        <p className="rpt-note">{t('report.summary.usdNote', { date: formatDate(oldest, locale) })}</p>
      )}
    </section>
  )
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

/** The score on its 0–100 scale, lower better: the band's colours, the mark,
 * the band in words and the move since the previous rating. */
function ScoreScale({
  score,
  previousScore,
  t,
  locale,
}: {
  score: number
  previousScore: number | string | null
  t: TFunction
  locale: string
}) {
  return (
    <div className="rpt-scale">
      <div className="rpt-scale-bar">
        {scaleStretches().map((g) => (
          <i key={g.code} style={{ background: g.color, flexGrow: g.width }} />
        ))}
        <span className="rpt-scale-mark" style={{ left: `${clampScore(score)}%` }}>
          <b>{formatAmount(score, locale, 0)}</b>
        </span>
      </div>
      <div className="rpt-scale-ends">
        <span>{t('report.scale.best')}</span>
        <span>
          {t('report.scale.position', { score: formatAmount(score, locale, 0), band: bandText(t, score) })}
          <ScoreChangeNote
            score={score}
            previousScore={previousScore === null ? null : Number(previousScore)}
            t={t}
            locale={locale}
            bare
          />
        </span>
        <span>{t('report.scale.worst')}</span>
      </div>
    </div>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <tr>
      <td>{label}</td>
      <td>{children}</td>
    </tr>
  )
}

/** «2025 ф. г. · KRW · официальная · не аудирована · источник: …» */
function statementBasis(s: StatementBundle, t: TFunction): string {
  return [
    t('report.general.fy', { year: s.fiscal_year }),
    s.currency_code,
    t(`fin.reportTypes.${s.report_type}`),
    t(s.audited ? 'report.summary.audited' : 'report.summary.notAudited'),
    s.source ? t('report.summary.source', { source: s.source }) : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

function PaymentLine({ record, t }: { record: BuyerRecord; t: TFunction }) {
  const { overdues, openOverdues, claims, openClaims } = record
  if (overdues.length === 0 && claims.length === 0) return <>{t('limits.dossier.points.cleanRecord')}</>
  return (
    <span className={openOverdues.length > 0 || openClaims.length > 0 ? 'is-neg' : ''}>
      {t('report.summary.paymentLine', {
        overdues: openOverdues.length,
        overduesAll: overdues.length,
        claims: openClaims.length,
        claimsAll: claims.length,
      })}
    </span>
  )
}

const RECORDS_SHOWN = 8

/** How the buyer has paid our policyholders: the record behind the summary's
 * line, newest first. Renders nothing while loading, never an empty claim. */
export function PaymentExperience({ entityId, t, locale }: { entityId: string; t: TFunction; locale: string }) {
  const record = useBuyerRecord(entityId)
  if (record.loading || record.failed) return null
  const money = (v: number, ccy: string) => `${formatAmount(Number(v), locale, 0)} ${ccy}`
  const rows = [
    ...record.overdues.map((o) => ({
      id: o.id,
      date: o.first_due_date,
      kind: t('report.payments.overdue'),
      policy: o.policy_number,
      amount: money(o.overdue_amount, o.currency_code),
      state:
        o.status === 'open'
          ? t('report.payments.openDays', { days: o.days_past_due })
          : t(`overdues.statuses.${o.status}`),
      bad: o.status === 'open' || o.status === 'escalated_to_claim',
    })),
    ...record.claims.map((c) => ({
      id: c.id,
      date: c.filed_at ?? c.created_at,
      kind: t('report.payments.claim', { number: c.claim_number }),
      policy: c.policy_number,
      amount: money(c.claimed_amount, c.currency_code),
      state: t(`claims.statuses.${c.status}`),
      bad: true,
    })),
  ].sort((x, y) => y.date.localeCompare(x.date))

  return (
    <section className="rpt-section rpt-keep">
      <h2 className="rpt-h2">{t('report.payments.title')}</h2>
      {rows.length === 0 ? (
        <p>{t('report.payments.empty')}</p>
      ) : (
        <div className="rpt-scroll">
          <table className="rpt-table">
            <thead>
              <tr>
                <th>{t('report.payments.what')}</th>
                <th style={{ textAlign: 'left' }}>{t('report.payments.date')}</th>
                <th style={{ textAlign: 'left' }}>{t('report.payments.policy')}</th>
                <th>{t('report.payments.amount')}</th>
                <th style={{ textAlign: 'left' }}>{t('report.payments.state')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, RECORDS_SHOWN).map((r) => (
                <tr key={r.id}>
                  <td style={{ fontWeight: 700 }}>{r.kind}</td>
                  <td>{formatDate(r.date, locale)}</td>
                  <td>{r.policy}</td>
                  <td className="rpt-num">{r.amount}</td>
                  <td className={r.bad ? 'is-neg' : ''}>{r.state}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rows.length > RECORDS_SHOWN && (
        <p className="rpt-note">{t('report.payments.more', { count: rows.length - RECORDS_SHOWN })}</p>
      )}
      <p className="rpt-note">{t('report.payments.note')}</p>
    </section>
  )
}

/** Who and what stands behind the report: the rating's authors, the engine
 * version and where each year's figures came from. */
export function ReportProvenance({ report, t, locale }: Props) {
  const staff = useStaffDirectory()
  const a = report.latestAssessment
  const name = (id: string | null) => {
    const m = id ? staff.data?.get(id) : undefined
    return m ? m.full_name || m.email : null
  }
  const by = (id: string | null, at: string) => [name(id), formatDate(at, locale)].filter(Boolean).join(', ')
  return (
    <section className="rpt-section rpt-keep">
      <h2 className="rpt-h2">{t('report.provenance.title')}</h2>
      <table className="rpt-kv">
        <tbody>
          {a && (
            <>
              <Row label={t(a.source === 'manual' ? 'report.provenance.proposed' : 'report.provenance.calculated')}>
                {by(a.created_by, a.created_at)}
                {a.source === 'engine' && ` · ${t('report.provenance.engine', { version: a.engine_version })}`}
              </Row>
              <Row label={t('report.provenance.confirmed')}>
                {a.confirmed_at ? by(a.confirmed_by, a.confirmed_at) : t('report.provenance.notConfirmed')}
              </Row>
            </>
          )}
          {[...report.company].reverse().map((s) => (
            <Row key={s.id} label={t('report.provenance.statement', { year: s.fiscal_year })}>
              {statementBasis(s, t).split(' · ').slice(1).join(' · ')}
            </Row>
          ))}
        </tbody>
      </table>
    </section>
  )
}
