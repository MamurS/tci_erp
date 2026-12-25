/**
 * Entry form for a statement on a national form (the buyer's country's
 * framework, migration 0049): renders both forms from template lines exactly
 * as officially structured — with the caption as printed on the form when
 * it is in another language — with live amber checks on the form's own
 * arithmetic and a live IFRS mapping preview with cross-check warnings.
 * Values are stored exactly as entered; analysis always runs on the IFRS
 * result.
 */

import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Card, PanelGrid } from '../../../components/ui'
import { formatAmount } from '../../../lib/format'
import { statementPeriodLabel } from '../types'
import type { StatementBundle, StatementUnit } from '../types'
import { fillTotals, unitFactor } from './entryAids'
import type { EntrySummary } from './entryAids'
import { EntryGrid } from './EntryGrid'
import type { EntryLine } from './EntryGrid'
import { localName, originalCaption, templateName } from './frameworkText'
import {
  useFrameworkTemplates,
  useLocalValues,
  useTemplateMappings,
  valueKey,
} from './localApi'
import type { LocalStatementSaveInput, StatementTemplate } from './localApi'
import { mapLocalStatement, templateRules, validateLocalStatement } from './mapping'

interface LocalStatementFormProps {
  /** The framework whose forms are typed in (the buyer's country's, or the
   *  one a saved statement was entered on). */
  frameworkCode: string
  existing: StatementBundle | null
  /** The latest earlier statement on the same form, shown beside this one. */
  previous: StatementBundle | null
  unit: StatementUnit
  year: number
  /** A figure was typed or pasted. */
  onEdit: () => void
  /** Called on every change so the parent Save button can persist. */
  onStateChange: (state: LocalFormState) => void
}

export interface LocalFormState {
  ready: boolean
  summary: EntrySummary
  /** Counts the totals left empty; null when there are none to count. */
  fill: (() => void) | null
  buildInput: () => Omit<LocalStatementSaveInput, 'header'>
}

export function LocalStatementForm({
  frameworkCode,
  existing,
  previous,
  unit,
  year,
  onEdit,
  onStateChange,
}: LocalStatementFormProps) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'

  const { data: templates } = useFrameworkTemplates(frameworkCode)
  const templateIds = useMemo(() => (templates ?? []).map((x) => x.id), [templates])
  const { data: mappings } = useTemplateMappings(templateIds)
  const { data: existingValues } = useLocalValues(existing?.id)
  const { data: lastValues } = useLocalValues(previous?.id)

  /** valueKey(templateCode, lineCode) -> amount */
  const [values, setValues] = useState<Record<string, number | null>>({})
  const [loaded, setLoaded] = useState(false)

  // Load existing values (keyed by template_line_id -> translate to keys).
  useEffect(() => {
    if (!existing || !templates || !existingValues || loaded) return
    const next: Record<string, number | null> = {}
    for (const template of templates) {
      for (const line of template.statement_template_lines) {
        if (line.id in existingValues) {
          next[valueKey(template.code, line.line_code)] = existingValues[line.id]
        }
      }
    }
    setValues(next)
    setLoaded(true)
  }, [existing, templates, existingValues, loaded])

  // Per-template value maps and warnings.
  const perTemplate = useMemo(() => {
    return (templates ?? []).map((template) => {
      const localValues: Record<string, number | null> = {}
      for (const line of template.statement_template_lines) {
        const v = values[valueKey(template.code, line.line_code)]
        if (v !== null && v !== undefined) localValues[line.line_code] = v
      }
      const rules = templateRules(template.statement_template_lines)
      const subtotalWarnings = validateLocalStatement(rules, localValues)
      const lineIdSet = new Set(template.statement_template_lines.map((l) => l.id))
      const templateMappings = (mappings ?? []).filter((m) => lineIdSet.has(m.template_line_id))
      const mapped = mapLocalStatement(rules, localValues, templateMappings)
      return { template, rules, localValues, subtotalWarnings, mapped, crossChecks: mapped.warnings }
    })
  }, [templates, values, mappings])

  // Expose state to the parent (save handler).
  useEffect(() => {
    const ready = Boolean(templates?.length && mappings)
    const of = (kind: string) => perTemplate.find((p) => p.template.form_kind === kind)?.mapped
    const sheet = of('balance_sheet')?.balanceSheet
    const income = of('income_statement')?.incomeStatement
    const totals = Object.fromEntries(
      perTemplate.flatMap((p) =>
        Object.entries(fillTotals(p.rules, p.localValues)).map(([code, v]) => [valueKey(p.template.code, code), v]),
      ),
    )
    onStateChange({
      ready,
      summary: {
        filled: Object.values(values).filter((v) => v !== null).length,
        lines: perTemplate.reduce((n, p) => n + p.template.statement_template_lines.length, 0),
        assets: sheet?.total_assets ?? null,
        funding: sheet?.total_equity_and_liabilities ?? null,
        revenue: income?.revenue ?? null,
        netProfit: income?.net_profit ?? null,
        warnings: perTemplate.reduce((n, p) => n + p.subtotalWarnings.length + p.crossChecks.length, 0),
      },
      fill: Object.keys(totals).length
        ? () => {
            setValues((was) => ({ ...was, ...totals }))
            onEdit()
          }
        : null,
      buildInput: () => ({
        templates: templates ?? [],
        values,
        mappings: mappings ?? [],
      }),
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templates, mappings, perTemplate])

  if (!templates?.length) {
    return (
      <Card className="p-5 text-body text-slate-500">{t('fin.local.noTemplates')}</Card>
    )
  }

  const previousValues = previous && lastValues ? scaled(templates, lastValues, unitFactor(previous.unit, unit)) : null

  return (
    <PanelGrid cols="xl:grid-cols-2">
      {perTemplate.map(({ template, subtotalWarnings, crossChecks }) => (
        <EntryGrid
          key={template.id}
          title={templateName(template, locale)}
          hint={
            <>
              {template.name_local && template.name_local !== templateName(template, locale) && <p>{template.name_local}</p>}
              <p>
                {t('fin.local.enterAsReported')} {t(`fin.local.fidelity.${template.fidelity}`)}
              </p>
            </>
          }
          year={year}
          values={values}
          previous={previousValues}
          previousLabel={previous ? statementPeriodLabel(previous) : null}
          onChange={(changed) => {
            setValues((was) => ({ ...was, ...changed }))
            onEdit()
          }}
          lines={template.statement_template_lines.map((line, i, all): EntryLine => ({
            key: valueKey(template.code, line.line_code),
            code: line.line_code,
            captions: [line.name_en, line.name_ru, line.name_uz, line.name_local ?? ''],
            caption: localName(line, locale),
            original: originalCaption(line, locale),
            heading: all[i - 1]?.section === line.section ? null : t(`fin.localSections.${line.section}`),
            indent: line.indent_level,
            total: line.is_subtotal,
            deduction: line.is_deduction,
            expected: subtotalWarnings.find((w) => w.lineCode === line.line_code)?.expected,
          }))}
          footer={
            crossChecks.length > 0 && (
              <div className="border-t border-warn-500/30 bg-warn-50 px-4 py-2 text-small text-warn-500">
                <p className="font-medium">{t('fin.local.crossCheckTitle')}</p>
                <ul className="mt-0.5 list-inside list-disc">
                  {crossChecks.map((w) => (
                    <li key={w.lineCode}>
                      {t('fin.local.crossCheckItem', {
                        line: w.lineCode,
                        local: formatAmount(w.localValue, locale),
                        computed: formatAmount(w.computedValue, locale),
                        column: t(`fin.lines.${w.ifrsColumn}`),
                      })}
                    </li>
                  ))}
                </ul>
              </div>
            )
          }
        />
      ))}
    </PanelGrid>
  )
}

/** Last period's figures by line, in this statement's unit. */
function scaled(
  templates: readonly StatementTemplate[],
  byLineId: Readonly<Record<string, number | null>>,
  factor: number,
): Record<string, number | null> {
  const out: Record<string, number | null> = {}
  for (const template of templates)
    for (const line of template.statement_template_lines) {
      const v = byLineId[line.id]
      if (v !== null && v !== undefined) out[valueKey(template.code, line.line_code)] = v * factor
    }
  return out
}
