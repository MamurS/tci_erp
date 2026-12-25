/**
 * The buyer package as an editable list: a company from the registry or a
 * bare name, the limit asked for and the payment terms — typed row by row, or
 * a whole list pasted from Excel and matched to the registry at once.
 */

import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ClipboardPaste, Plus, X } from 'lucide-react'

import { AmountInput, Button, Textarea } from '../../components/ui'
import { amountToPlain } from '../../components/ui/amount'
import { formatAmount } from '../../lib/format'
import { useEntities } from '../entities/api'
import { EntityPicker } from '../entities/EntityPicker'
import { matchCompany } from '../entities/matchCompany'
import { emptyRow, isBlank, packageTotal, pastedBuyers, rowProblem } from './packageRows'
import type { PackageRow } from './packageRows'

const TERMS = [30, 60, 90, 120] as const

export function PackageEditor({
  rows,
  onChange,
  currency,
  applicantId,
  lockedReason,
}: {
  rows: readonly PackageRow[]
  onChange: (rows: PackageRow[]) => void
  currency: string | null
  applicantId: string | null
  /** Why this saved row may not be taken out (it already carries a limit request). */
  lockedReason?: (row: PackageRow) => string | null
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const { data: entities } = useEntities()
  const [pasting, setPasting] = useState(false)
  const [text, setText] = useState('')
  const found = useMemo(() => pastedBuyers(text), [text])

  const patch = (key: string, change: Partial<PackageRow>) => onChange(rows.map((r) => (r.key === key ? { ...r, ...change } : r)))
  const filled = rows.filter((r) => !isBlank(r))

  const addPasted = () => {
    const registry = (entities ?? []).filter((e) => e.id !== applicantId)
    const used = new Set(rows.map((r) => r.entity_id).filter(Boolean))
    const added = found.map((b) => {
      const match = matchCompany(b.name, b.registrationNumber, registry).exact
      const id = match && !used.has(match.id) ? match.id : null
      if (id) used.add(id)
      return emptyRow({ entity_id: id, proposed_name: id ? '' : b.name, amount: amountToPlain(b.amount), days: b.days === null ? '' : String(b.days) })
    })
    onChange([...rows.filter((r) => !isBlank(r)), ...added])
    setText('')
    setPasting(false)
  }

  return (
    <div className="min-w-0" data-package-editor>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-body font-semibold text-slate-800">{t('requests.buyerPackage')}</h3>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" aria-expanded={pasting} onClick={() => setPasting((v) => !v)}>
            <ClipboardPaste />
            {t('requests.edit.paste')}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onChange([...rows, emptyRow()])}>
            <Plus />
            {t('requests.addBuyer')}
          </Button>
        </div>
      </div>

      {pasting && (
        <div className="mb-3 rounded-lg border border-accent-600/30 bg-accent-50 p-3">
          <p className="mb-2 text-small text-slate-700">{t('requests.edit.pasteHint')}</p>
          <Textarea rows={4} autoFocus value={text} onChange={(e) => setText(e.target.value)} aria-label={t('requests.edit.paste')} />
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <Button size="sm" disabled={!found.length} onClick={addPasted}>
              {t('requests.edit.pasteAdd', { count: found.length })}
            </Button>
            {text.trim() && !found.length && <span className="text-small text-warn-500">{t('requests.edit.pasteNone')}</span>}
          </div>
        </div>
      )}

      <div className="overflow-hidden rounded-lg border border-slate-200">
        <div className={`${ROW} hidden bg-slate-50 py-2 text-caption font-semibold text-slate-600 sm:grid`}>
          <span>{t('requests.edit.company')}</span>
          <span className="text-right">{t('requests.edit.amount')}</span>
          <span className="text-right">{t('requests.edit.days')}</span>
          <span />
        </div>
        {rows.map((row, i) => {
          const problem = isBlank(row) ? null : rowProblem(row, rows)
          const locked = lockedReason?.(row) ?? null
          const company = row.identified ? entities?.find((e) => e.id === row.entity_id)?.name : undefined
          return (
            <div key={row.key} data-package-row className={`${ROW} grid items-start border-t border-slate-100 py-2 first:border-t-0`}>
              <div className="min-w-0 phone:col-span-3">
                {row.identified ? (
                  <p className="py-2 text-body font-medium wrap-anywhere text-slate-800">{company ?? row.proposed_name}</p>
                ) : (
                  <EntityPicker
                    value={row.entity_id}
                    onChange={(id) => patch(row.key, { entity_id: id, ...(id ? { proposed_name: '' } : {}) })}
                    text={row.proposed_name}
                    onTextChange={(name) => patch(row.key, { proposed_name: name })}
                    exclude={applicantId ? [applicantId] : undefined}
                    placeholder={t('picker.buyerPlaceholder')}
                    invalid={problem === 'twice'}
                    aria-label={t('requests.edit.companyOf', { n: i + 1 })}
                  />
                )}
                {problem === 'twice' && <p className="mt-1 text-caption text-neg-500">{t('requests.errors.buyerTwice')}</p>}
              </div>
              <Cell label={t('requests.edit.amount')}>
                <AmountInput
                  value={row.amount}
                  onChange={(amount) => patch(row.key, { amount })}
                  suffix={currency ?? undefined}
                  aria-label={t('requests.edit.amountOf', { n: i + 1 })}
                />
              </Cell>
              <Cell label={t('requests.edit.days')}>
                <AmountInput
                  value={row.days}
                  decimals={0}
                  onChange={(days) => patch(row.key, { days })}
                  aria-label={t('requests.edit.daysOf', { n: i + 1 })}
                />
              </Cell>
              <span title={locked ?? undefined} className="inline-flex justify-end phone:self-end">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={Boolean(locked)}
                  onClick={() => onChange(rows.filter((r) => r.key !== row.key))}
                  aria-label={t('requests.edit.remove', { n: i + 1 })}
                >
                  <X className="size-4" />
                </Button>
              </span>
            </div>
          )
        })}
        {!rows.length && <p className="px-3 py-4 text-small text-slate-500">{t('requests.noBuyersHint')}</p>}
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-slate-200 bg-slate-50 px-3 py-2">
          <span className="flex flex-wrap items-center gap-2 text-caption text-slate-600">
            {t('requests.edit.daysForAll')}
            {TERMS.map((d) => (
              <Button key={d} size="sm" variant="secondary" disabled={!rows.length} onClick={() => onChange(rows.map((r) => ({ ...r, days: String(d) })))}>
                {d}
              </Button>
            ))}
          </span>
          <span className="text-small text-slate-600" data-package-total>
            {t('requests.edit.total', { count: filled.length })}{' '}
            <strong className="num font-semibold text-slate-800">
              {formatAmount(packageTotal(rows), locale)} {currency ?? ''}
            </strong>
          </span>
        </div>
      </div>
    </div>
  )
}

const ROW =
  'gap-2 px-3 grid-cols-[minmax(0,1fr)_minmax(0,6rem)_2.5rem] sm:grid-cols-[minmax(0,1fr)_minmax(0,12rem)_minmax(0,6rem)_2.5rem]'

function Cell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <span aria-hidden className="mb-1 block text-caption text-slate-500 sm:hidden">
        {label}
      </span>
      {children}
    </div>
  )
}
