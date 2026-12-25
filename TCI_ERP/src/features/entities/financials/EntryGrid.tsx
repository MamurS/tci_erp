/**
 * The lines of one form being typed in: caption, last period's figure beside
 * it, the field. Enter and Shift+Enter walk the fields as in a spreadsheet;
 * a column copied from one opens the paste dialog from the line it was put on.
 */

import { Fragment, useEffect, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ClipboardPaste } from 'lucide-react'

import { AmountInput, Button, Card } from '../../../components/ui'
import { amountToPlain, parseAmount } from '../../../components/ui/amount'
import { formatAmount } from '../../../lib/format'
import { PasteDialog } from './PasteDialog'
import type { PasteLine } from './pasteStatement'

export interface EntryLine extends PasteLine {
  caption: string
  /** The caption as printed on the form, when it is in another language. */
  original?: string | null
  /** A heading above this line. */
  heading?: string | null
  indent?: number
  total?: boolean
  /** What the form's own arithmetic gives, when the typed figure disagrees. */
  expected?: number | null
}

export function EntryGrid({
  title,
  hint,
  lines,
  values,
  previous,
  previousLabel,
  year,
  onChange,
  footer,
}: {
  title: string
  hint?: ReactNode
  lines: readonly EntryLine[]
  values: Readonly<Record<string, number | null | undefined>>
  /** Last period's figures, already in this statement's unit. */
  previous: Readonly<Record<string, number | null | undefined>> | null
  previousLabel: string | null
  year: number
  onChange: (values: Record<string, number | null>) => void
  footer?: ReactNode
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const [paste, setPaste] = useState<{ from: string | null; text: string } | null>(null)
  const codes = lines.some((l) => l.code)
  const row = `grid items-center gap-2 px-4 ${
    codes
      ? previous
        ? 'grid-cols-[2.25rem_minmax(0,1fr)_8rem] sm:grid-cols-[2.25rem_minmax(0,1fr)_6rem_8rem]'
        : 'grid-cols-[2.25rem_minmax(0,1fr)_8rem]'
      : previous
        ? 'grid-cols-[minmax(0,1fr)_8rem] sm:grid-cols-[minmax(0,1fr)_6rem_8rem]'
        : 'grid-cols-[minmax(0,1fr)_8rem]'
  }`

  return (
    <Card className="min-w-0 overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
        <div className="min-w-0 flex-1 basis-60">
          <h2 className="text-body font-semibold text-slate-900">{title}</h2>
          {hint && <div className="text-caption text-slate-500">{hint}</div>}
        </div>
        <Button size="sm" variant="secondary" onClick={() => setPaste({ from: null, text: '' })}>
          <ClipboardPaste />
          {t('fin.entry.paste')}
        </Button>
      </div>
      {previous && (
        <div className={`${row} hidden border-b border-slate-100 py-2 text-caption text-slate-500 sm:grid`}>
          {codes && <span />}
          <span />
          <span className="text-right">{previousLabel}</span>
          <span className="text-right font-medium text-slate-700">{t('fin.entry.thisPeriod')}</span>
        </div>
      )}
      {lines.map((line) => {
        const before = previous?.[line.key]
        return (
          <Fragment key={line.key}>
            {line.heading && <div className="px-4 pt-3 pb-1 text-caption font-semibold text-slate-500">{line.heading}</div>}
            <div className={`${row} border-t border-slate-100 py-1 ${line.total ? 'bg-slate-50 font-medium' : ''}`}>
              {codes && (
                <span className="truncate text-caption tabular-nums text-slate-500" title={line.code}>
                  {line.code}
                </span>
              )}
              <div className="min-w-0 hyphens-auto wrap-anywhere" style={{ paddingLeft: `${(line.indent ?? 0) * 0.875}rem` }}>
                <span className="text-small leading-snug text-slate-700">{line.caption}</span>
                {line.deduction && codes && (
                  <span className="ml-1 text-caption text-slate-500" title={t('fin.local.deductionHint')}>
                    (−)
                  </span>
                )}
                {line.original && <span className="hidden text-caption sm:block text-slate-500">{line.original}</span>}
                {line.expected !== null && line.expected !== undefined && (
                  <span className="block text-caption text-warn-500">
                    {t('fin.warnings.subtotalMismatch', { expected: formatAmount(line.expected, locale) })}
                  </span>
                )}
              </div>
              {previous && (
                <span className="num hidden text-right text-caption text-slate-500 sm:block">
                  {before === null || before === undefined ? '—' : formatAmount(before, locale)}
                </span>
              )}
              <LineField
                label={line.caption}
                value={values[line.key] ?? null}
                warning={line.expected !== null && line.expected !== undefined}
                onChange={(v) => onChange({ [line.key]: v })}
                onTable={(text) => setPaste({ from: line.key, text })}
              />
            </div>
          </Fragment>
        )
      })}
      {footer}
      {paste && (
        <PasteDialog
          title={title}
          lines={lines}
          year={year}
          from={paste.from}
          initialText={paste.text}
          onApply={onChange}
          onClose={() => setPaste(null)}
        />
      )}
    </Card>
  )
}

/** To the next field of the whole statement, across its forms. */
function walk(e: KeyboardEvent<HTMLInputElement>) {
  if (e.key !== 'Enter') return
  e.preventDefault()
  const fields = [...document.querySelectorAll<HTMLInputElement>('[data-entry-field]')]
  const next = fields[fields.indexOf(e.currentTarget) + (e.shiftKey ? -1 : 1)]
  next?.focus()
  next?.select()
}

function LineField({
  label,
  value,
  warning,
  onChange,
  onTable,
}: {
  label: string
  value: number | null
  warning: boolean
  onChange: (value: number | null) => void
  onTable: (text: string) => void
}) {
  const [raw, setRaw] = useState(amountToPlain(value))
  // A figure set from outside (a loaded statement, a paste, a counted total).
  useEffect(() => {
    setRaw((was) => (parseAmount(was) === value ? was : amountToPlain(value)))
  }, [value])

  return (
    <AmountInput
      allowNegative
      data-entry-field
      aria-label={label}
      value={raw}
      onKeyDown={walk}
      onPaste={(e) => {
        const text = e.clipboardData.getData('text/plain')
        if (!/[\t\n]/.test(text.trim())) return
        e.preventDefault()
        onTable(text)
      }}
      onChange={(plain) => {
        setRaw(plain)
        onChange(parseAmount(plain))
      }}
      className={`h-8! rounded! px-2! py-1! text-small! ${warning ? 'border-warn-500/50! bg-warn-50!' : 'border-slate-200!'}`}
    />
  )
}
