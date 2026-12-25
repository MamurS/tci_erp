/**
 * Entry of one financial statement: header fields and the two forms, typed
 * line by line beside last period's figures or pasted from a spreadsheet,
 * with the form's own arithmetic checked (amber, never blocking) and the
 * result always in view at the bottom. `?request=` is the data request it
 * answers: saving closes it.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'

import { Button, Callout, Card, DateInput, Field, Input, PageHeader, PanelGrid, Segmented, Select, Spinner, useLeaveGuard } from '../../../components/ui'
import { useResolveRequest } from '../../data/api'
import {
  useEntity,
  useCreateStatement,
  useCurrencies,
  useStatements,
  useUpdateStatement,
} from '../api'
import type { StatementHeaderInput } from '../api'
import {
  BALANCE_SHEET_KEYS,
  emptyBalanceSheet,
  emptyIncomeStatement,
  INCOME_STATEMENT_KEYS,
  statementPeriodLabel,
} from '../types'
import type {
  BalanceSheetValues,
  IncomeStatementValues,
  StatementKind,
  StatementUnit,
} from '../types'
import { BALANCE_SHEET_SECTIONS, INCOME_STATEMENT_SECTIONS } from './lines'
import type { SectionDef } from './lines'
import { validateBalanceSheet, validateIncomeStatement } from './validation'
import type { ValidationWarning } from './validation'
import { EntryBar } from './EntryBar'
import { EntryGrid } from './EntryGrid'
import type { EntryLine } from './EntryGrid'
import { fillTotals, IFRS_DEDUCTIONS, IFRS_RULES, previousStatement, unitFactor } from './entryAids'
import type { EntrySummary } from './entryAids'
import { LocalStatementForm } from './LocalStatementForm'
import type { LocalFormState } from './LocalStatementForm'
import { defaultStatementCurrency } from './countryCurrency'
import { frameworkShort, localName, templateName } from './frameworkText'
import {
  useCountryFramework,
  useCreateLocalStatement,
  useFrameworkTemplates,
  useTemplateFrameworkIndex,
  useUpdateLocalStatement,
} from './localApi'

export function StatementFormPage() {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const navigate = useNavigate()
  const { id: entityId = '', statementId } = useParams()
  const isEdit = Boolean(statementId)
  const [params] = useSearchParams()
  const requestId = params.get('request')
  const resolveRequest = useResolveRequest()
  const back = requestId ? `/data/requests/${requestId}` : `/entities/${entityId}?tab=financials`

  const { data: buyer } = useEntity(entityId)
  const { data: statements, isLoading } = useStatements(entityId)
  const { data: currencies } = useCurrencies()
  const createStatement = useCreateStatement(entityId)
  const updateStatement = useUpdateStatement(entityId, statementId ?? '')

  const existing = useMemo(
    () => statements?.find((s) => s.id === statementId) ?? null,
    [statements, statementId],
  )

  const [kind, setKind] = useState<StatementKind>('annual')
  const [reportType, setReportType] = useState<'statutory' | 'management'>('statutory')
  const [fiscalYear, setFiscalYear] = useState(new Date().getFullYear() - 1)
  const [fiscalQuarter, setFiscalQuarter] = useState(1)
  const [chosenEnd, setPeriodEnd] = useState<string | null>(null)
  const periodEnd = chosenEnd ?? calendarEnd(fiscalYear, kind === 'quarterly' ? fiscalQuarter : null)
  const [dirty, setDirty] = useState(false)
  const edited = useCallback(() => setDirty(true), [])
  const guard = useLeaveGuard(dirty, {
    title: t('fin.entry.leaveTitle'),
    message: t('fin.entry.leaveBody'),
    confirmLabel: t('fin.entry.leave'),
  })
  const [currency, setCurrency] = useState('UZS')
  const [unit, setUnit] = useState<StatementUnit>('thousands')
  const [audited, setAudited] = useState(false)
  const [source, setSource] = useState('')
  const [bs, setBs] = useState<BalanceSheetValues>(emptyBalanceSheet())
  const [pnl, setPnl] = useState<IncomeStatementValues>(emptyIncomeStatement())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [basis, setBasis] = useState<'ifrs' | 'local'>('ifrs')
  const [basisTouched, setBasisTouched] = useState(false)
  const [localState, setLocalState] = useState<LocalFormState | null>(null)
  // The form follows the buyer's country (0049). A statement already saved
  // keeps the forms it was entered on, whatever the country points at now.
  const { data: countryFramework } = useCountryFramework(buyer?.country_code)
  const { data: templateIndex } = useTemplateFrameworkIndex()
  const frameworkCode = existing?.template_id
    ? templateIndex?.[existing.template_id]
    : countryFramework && countryFramework.kind !== 'ifrs'
      ? countryFramework.code
      : undefined
  const { data: templates } = useFrameworkTemplates(frameworkCode)
  const createLocalStatement = useCreateLocalStatement(entityId)
  const updateLocalStatement = useUpdateLocalStatement(entityId, statementId ?? '')
  const localAvailable = Boolean(templates?.length)
  const frameworkLabel = countryFramework ? frameworkShort(countryFramework, locale) : ''

  // A new statement opens on the country's own form when there is one; the
  // analyst can still switch to IFRS (a buyer that files IFRS accounts).
  useEffect(() => {
    if (!isEdit && !basisTouched && localAvailable) setBasis('local')
  }, [isEdit, basisTouched, localAvailable])

  // ...and in the country's currency, when the reference table has it.
  const [currencyTouched, setCurrencyTouched] = useState(false)
  useEffect(() => {
    if (isEdit || currencyTouched) return
    const preset = defaultStatementCurrency(buyer?.country_code, (currencies ?? []).map((c) => c.code))
    if (preset) setCurrency(preset)
  }, [isEdit, currencyTouched, buyer?.country_code, currencies])

  useEffect(() => {
    if (existing) {
      setKind(existing.statement_kind)
      setFiscalYear(existing.fiscal_year)
      setFiscalQuarter(existing.fiscal_quarter ?? 1)
      setPeriodEnd(existing.period_end_date)
      setCurrency(existing.currency_code)
      setUnit(existing.unit)
      setAudited(existing.audited)
      setSource(existing.source ?? '')
      setBasis(existing.accounting_basis)
      setReportType(existing.report_type)
      setBs({ ...emptyBalanceSheet(), ...existing.balance_sheets })
      setPnl({ ...emptyIncomeStatement(), ...existing.income_statements })
    }
  }, [existing])

  const bsWarnings = useMemo(() => validateBalanceSheet(bs), [bs])
  const pnlWarnings = useMemo(() => validateIncomeStatement(pnl), [pnl])

  const previous = previousStatement(
    statements ?? [],
    {
      id: statementId,
      kind,
      year: fiscalYear,
      quarter: kind === 'quarterly' ? fiscalQuarter : null,
      currency,
      basis,
      frameworkCode,
    },
    (id) => templateIndex?.[id],
  )
  const before = previous && basis === 'ifrs' ? unitFactor(previous.unit, unit) : null
  const typed = { ...bs, ...pnl } as Record<string, number | null>
  const totals = basis === 'ifrs' ? fillTotals(IFRS_RULES, typed) : {}
  const summary: EntrySummary | null =
    basis === 'local'
      ? (localState?.summary ?? null)
      : {
          filled: [...BALANCE_SHEET_KEYS, ...INCOME_STATEMENT_KEYS].filter((k) => typed[k] !== null).length,
          lines: BALANCE_SHEET_KEYS.length + INCOME_STATEMENT_KEYS.length,
          assets: bs.total_assets,
          funding: bs.total_equity_and_liabilities,
          revenue: pnl.revenue,
          netProfit: pnl.net_profit,
          warnings: bsWarnings.length + pnlWarnings.length,
        }
  const putBs = (changed: Record<string, number | null>) => {
    setBs((was) => ({ ...was, ...changed }))
    setDirty(true)
  }
  const putPnl = (changed: Record<string, number | null>) => {
    setPnl((was) => ({ ...was, ...changed }))
    setDirty(true)
  }
  const fill =
    basis === 'local'
      ? (localState?.fill ?? null)
      : Object.keys(totals).length
        ? () => {
            const part = (keys: readonly string[]) => Object.fromEntries(Object.entries(totals).filter(([k]) => keys.includes(k)))
            putBs(part(BALANCE_SHEET_KEYS))
            putPnl(part(INCOME_STATEMENT_KEYS))
          }
        : null

  const handleSave = async () => {
    if (!periodEnd) {
      setError(t('fin.form.periodEndRequired'))
      return
    }
    setSaving(true)
    setError(null)
    const primaryTemplate = templates?.find((x) => x.form_kind === 'balance_sheet')
    const header: StatementHeaderInput = {
      entity_id: entityId,
      statement_kind: kind,
      fiscal_year: fiscalYear,
      fiscal_quarter: kind === 'quarterly' ? fiscalQuarter : null,
      period_end_date: periodEnd,
      currency_code: currency,
      unit,
      audited,
      source: source.trim() || null,
      report_type: reportType,
      accounting_basis: basis,
      template_id: basis === 'local' ? (primaryTemplate?.id ?? null) : null,
      mapping_status: basis === 'local' ? 'stale' : 'n/a',
    }
    try {
      if (basis === 'local') {
        if (!localState?.ready) return
        const input = { header, ...localState.buildInput() }
        if (isEdit) {
          await updateLocalStatement.mutateAsync(input)
        } else {
          await createLocalStatement.mutateAsync(input)
        }
      } else if (isEdit) {
        await updateStatement.mutateAsync({ header, balanceSheet: bs, incomeStatement: pnl })
      } else {
        await createStatement.mutateAsync({ header, balanceSheet: bs, incomeStatement: pnl })
      }
      // The statement is saved whatever happens to the request it answers:
      // the request page still offers to close it by hand.
      if (requestId) await resolveRequest.mutateAsync({ id: requestId, outcome: 'updated' }).catch(() => undefined)
      void navigate(back)
    } catch (e) {
      const message = e instanceof Error ? e.message : ''
      setError(
        message.includes('financial_statements_unique_period')
          ? t('fin.form.duplicatePeriod')
          : t('common.saveFailed'),
      )
      setSaving(false)
    }
  }

  if (isEdit && isLoading) return <Spinner label={t('common.loading')} />

  return (
    <div>
      <PageHeader
        title={isEdit && existing ? `${t('fin.editStatement')} — ${statementPeriodLabel(existing)}` : t('fin.addStatement')}
        subtitle={
          <Link to={back} className="text-accent-700 hover:underline">
            ← {buyer?.name ?? t('nav.buyers')}
          </Link>
        }
        actions={
          <Button variant="secondary" onClick={() => guard.leave(back)}>
            {t('common.cancel')}
          </Button>
        }
      />

      {error && (
        <div className="mb-4">
          <Callout tone="neg" title={error} />
        </div>
      )}
      {requestId && (
        <div className="mb-4">
          <Callout tone="info" title={t('fin.entry.answersRequest')} />
        </div>
      )}

      {/* Accounting basis (fixed after creation) */}
      <Card className="mb-5 flex flex-wrap items-center gap-4 p-5">
        <span className="text-small font-medium text-slate-600">{t('fin.local.basis')}</span>
        <Segmented
          value={basis}
          onChange={(key) => {
            setBasisTouched(true)
            setBasis(key as 'ifrs' | 'local')
          }}
          options={[
            { key: 'ifrs', label: t('fin.local.basisIfrs'), disabled: isEdit },
            {
              key: 'local',
              label: localAvailable && frameworkLabel
                ? t('fin.local.basisLocalNamed', { framework: frameworkLabel })
                : t('fin.local.basisLocal'),
              disabled: isEdit || !localAvailable,
            },
          ]}
        />
        <div className="basis-full text-small text-slate-500">
          {basis === 'local' && templates?.length ? (
            <>
              {templates.map((x) => templateName(x, locale)).join(' + ')}
              {countryFramework?.legal_basis && (
                <span className="block text-caption text-slate-500">{countryFramework.legal_basis}</span>
              )}
            </>
          ) : countryFramework?.kind === 'ifrs' ? (
            t('fin.local.ifrsFramework', { framework: localName(countryFramework, locale) })
          ) : countryFramework && localAvailable ? (
            t('fin.local.ifrsInsteadOfLocal', { framework: localName(countryFramework, locale) })
          ) : (
            !isEdit && t('fin.local.noFrameworkForCountry')
          )}
        </div>
      </Card>

      {/* Header fields */}
      <Card className="mb-5 grid grid-cols-2 gap-3 p-5 md:grid-cols-4">
        <Field label={t('fin.fields.kind')}>
          <Select value={kind} onChange={(e) => setKind(e.target.value as StatementKind)}>
            <option value="annual">{t('fin.kinds.annual')}</option>
            <option value="quarterly">{t('fin.kinds.quarterly')}</option>
          </Select>
        </Field>
        <Field label={t('fin.fields.reportType')}>
          <Select
            value={reportType}
            onChange={(e) => setReportType(e.target.value as 'statutory' | 'management')}
          >
            <option value="statutory">{t('fin.reportTypes.statutory')}</option>
            <option value="management">{t('fin.reportTypes.management')}</option>
          </Select>
        </Field>
        <Field label={t('fin.fields.fiscalYear')}>
          <Input
            type="number"
            value={fiscalYear}
            onChange={(e) => setFiscalYear(Number(e.target.value))}
            min={1990}
            max={2100}
          />
        </Field>
        {kind === 'quarterly' && (
          <Field label={t('fin.fields.fiscalQuarter')}>
            <Select value={fiscalQuarter} onChange={(e) => setFiscalQuarter(Number(e.target.value))}>
              {[1, 2, 3, 4].map((q) => (
                <option key={q} value={q}>
                  Q{q}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label={t('fin.fields.periodEnd')}>
          <DateInput value={periodEnd} onChange={setPeriodEnd} required />
        </Field>
        <Field label={t('fin.fields.currency')}>
          <Select
            value={currency}
            onChange={(e) => {
              setCurrencyTouched(true)
              setCurrency(e.target.value)
            }}
          >
            {(currencies ?? []).map((c) => (
              <option key={c.code} value={c.code}>
                {c.code}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('fin.fields.unit')}>
          <Select value={unit} onChange={(e) => setUnit(e.target.value as StatementUnit)}>
            <option value="units">{t('fin.units.units')}</option>
            <option value="thousands">{t('fin.units.thousands')}</option>
            <option value="millions">{t('fin.units.millions')}</option>
          </Select>
        </Field>
        <Field label={t('fin.fields.source')}>
          <Input value={source} onChange={(e) => setSource(e.target.value)} />
        </Field>
        <label className="flex items-center gap-2 self-end pb-2 text-body text-slate-700">
          <input
            type="checkbox"
            checked={audited}
            onChange={(e) => setAudited(e.target.checked)}
            className="accent-accent-600"
          />
          {t('fin.fields.audited')}
        </label>
      </Card>

      {basis === 'local' ? (
        <LocalStatementForm
          frameworkCode={frameworkCode ?? ''}
          existing={existing}
          previous={previous}
          unit={unit}
          year={fiscalYear}
          onEdit={edited}
          onStateChange={setLocalState}
        />
      ) : (
        <PanelGrid cols="xl:grid-cols-2">
          <EntryGrid
            title={t('fin.balanceSheetTitle')}
            lines={ifrsLines(BALANCE_SHEET_SECTIONS, bsWarnings, t)}
            values={bs}
            previous={before === null ? null : multiplied(previous?.balance_sheets, before)}
            previousLabel={previous ? statementPeriodLabel(previous) : null}
            year={fiscalYear}
            onChange={putBs}
            footer={
              bsWarnings.some((w) => w.totalKey === 'balance_equation') && (
                <div className="border-t border-warn-500/30 bg-warn-50 px-4 py-2 text-small text-warn-500">
                  {t('fin.warnings.balanceEquation')}
                </div>
              )
            }
          />
          <EntryGrid
            title={t('fin.incomeStatementTitle')}
            hint={t('fin.form.expensesPositiveHint')}
            lines={ifrsLines(INCOME_STATEMENT_SECTIONS, pnlWarnings, t)}
            values={pnl}
            previous={before === null ? null : multiplied(previous?.income_statements, before)}
            previousLabel={previous ? statementPeriodLabel(previous) : null}
            year={fiscalYear}
            onChange={putPnl}
          />
        </PanelGrid>
      )}
      <EntryBar
        summary={summary}
        unitLabel={`${t(`fin.units.${unit}`)}, ${currency}`}
        saving={saving}
        canSave={Boolean(summary?.filled) && (basis === 'ifrs' || Boolean(localState?.ready))}
        onTotals={fill}
        onSave={() => void handleSave()}
      />
      {guard.dialog}
    </div>
  )
}

/** The sections of the IFRS form as lines to type in. */
function ifrsLines<K extends string>(
  sections: SectionDef<K>[],
  warnings: readonly ValidationWarning[],
  t: TFunction,
): EntryLine[] {
  return sections.flatMap((section) =>
    section.lines.map((line, i): EntryLine => ({
      key: line.key,
      caption: t(`fin.lines.${line.key}`),
      captions: ['en', 'ru', 'uz'].map((lng) => t(`fin.lines.${line.key}`, { lng })),
      heading: i === 0 && sections.length > 1 ? t(`fin.sections.${section.sectionKey}`) : null,
      total: line.level !== 'line',
      deduction: IFRS_DEDUCTIONS.has(line.key),
      expected: warnings.find((w) => w.totalKey === line.key)?.expected,
    })),
  )
}

function multiplied(values: object | null | undefined, factor: number): Record<string, number | null> {
  return Object.fromEntries(
    Object.entries(values ?? {}).map(([k, v]) => [k, typeof v === 'number' || (typeof v === 'string' && v !== '' && Number.isFinite(Number(v))) ? Number(v) * factor : null]),
  )
}

/** The last day of the calendar period: offered until another is chosen. */
function calendarEnd(year: number, quarter: number | null): string {
  return `${year}-${['03-31', '06-30', '09-30', '12-31'][(quarter ?? 4) - 1]}`
}
