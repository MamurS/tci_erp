/** A form filled from a spreadsheet: pasted cells or an .xlsx file. Shows
 * which figure lands on which line before anything is written. */

import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FileSpreadsheet } from 'lucide-react'

import { Button, Callout, Chips, Field, FieldGroup, Modal, Textarea } from '../../../components/ui'
import { formatAmount } from '../../../lib/format'
import type { EntryLine } from './EntryGrid'
import { pastedValues, pasteStatement } from './pasteStatement'

export function PasteDialog({
  title,
  lines,
  year,
  from,
  initialText,
  onApply,
  onClose,
}: {
  title: string
  lines: readonly EntryLine[]
  year: number
  from: string | null
  initialText: string
  onApply: (values: Record<string, number>) => void
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const file = useRef<HTMLInputElement>(null)
  const [text, setText] = useState(initialText)
  const [sheets, setSheets] = useState<{ name: string; text: string }[]>([])
  const [sheet, setSheet] = useState<string | null>(null)
  const [picked, setPicked] = useState<number[] | null>(null)
  const [failed, setFailed] = useState(false)

  const pasted = useMemo(() => pasteStatement(text, lines, { from, year }), [text, lines, from, year])
  const columns = picked ?? pasted?.suggested ?? []
  const values = pasted ? pastedValues(pasted, columns) : {}
  const found = lines.filter((l) => values[l.key] !== undefined)

  const put = (next: string) => {
    setText(next)
    setPicked(null)
  }
  const read = async (chosen: File | undefined) => {
    if (!chosen) return
    setFailed(false)
    try {
      const { readWorkbook } = await import('./readWorkbook')
      const read = readWorkbook(await chosen.arrayBuffer())
      if (!read.length) throw new Error('empty')
      // The sheet that fills most of this form is offered first.
      const best = [...read].sort((a, b) => laid(b.text) - laid(a.text))[0]!
      setSheets(read)
      setSheet(best.name)
      put(best.text)
    } catch {
      setFailed(true)
    }
  }
  const laid = (candidate: string) => pasteStatement(candidate, lines, { year })?.rows.length ?? 0

  return (
    <Modal
      icon={<FileSpreadsheet />}
      open
      size="lg"
      onClose={onClose}
      title={t('fin.entry.paste')}
      description={title}
      status={text.trim() && !found.length ? t('fin.entry.nothingFound') : null}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            disabled={!found.length}
            onClick={() => {
              onApply(values)
              onClose()
            }}
          >
            {t('fin.entry.apply', { count: found.length })}
          </Button>
        </>
      }
    >
      <div className="flex min-w-0 flex-col gap-4" data-paste-statement>
        <Field label={t('fin.entry.pasteLabel')} hint={t('fin.entry.pasteHint')}>
          <Textarea rows={5} autoFocus value={text} onChange={(e) => put(e.target.value)} className="font-mono text-caption" />
        </Field>
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" variant="secondary" onClick={() => file.current?.click()}>
            <FileSpreadsheet />
            {t('fin.entry.openFile')}
          </Button>
          <input
            ref={file}
            type="file"
            accept=".xlsx,.xls"
            className="hidden"
            aria-label={t('fin.entry.openFile')}
            onChange={(e) => {
              void read(e.target.files?.[0])
              e.target.value = ''
            }}
          />
          {sheets.length > 1 && (
            <Chips
              value={sheet}
              label={t('fin.entry.sheet')}
              options={sheets.map((s) => ({ key: s.name, label: s.name }))}
              onChange={(name) => {
                setSheet(name)
                put(sheets.find((s) => s.name === name)?.text ?? '')
              }}
            />
          )}
        </div>
        {failed && <Callout tone="neg" title={t('fin.entry.fileFailed')} />}

        {pasted && pasted.columns.length > 1 && (
          <FieldGroup label={t('fin.entry.column')}>
            <div className="flex flex-wrap gap-2">
              {pasted.columns.map((c, i) => {
                const on = columns.includes(c.index)
                return (
                  <Button
                    key={c.index}
                    size="sm"
                    variant={on ? 'primary' : 'secondary'}
                    aria-pressed={on}
                    onClick={() => setPicked([c.index])}
                  >
                    {c.title ?? t('fin.entry.columnN', { n: i + 1 })} · {c.count}
                  </Button>
                )
              })}
            </div>
          </FieldGroup>
        )}

        {found.length > 0 && pasted && (
          <>
            <p className="text-small text-slate-600">{t(`fin.entry.by.${pasted.mode}`)}</p>
            <ul className="max-h-72 overflow-y-auto rounded-lg border border-slate-200" tabIndex={0} aria-label={t('fin.entry.preview')}>
              {found.map((l) => (
                <li key={l.key} className="flex items-baseline justify-between gap-4 border-b border-slate-100 px-3 py-2 text-small last:border-b-0">
                  <span className="min-w-0 wrap-anywhere text-slate-700">
                    {l.code && <span className="num mr-2 text-caption text-slate-500">{l.code}</span>}
                    {l.caption}
                  </span>
                  <span className="num shrink-0 font-medium text-slate-900">{formatAmount(values[l.key]!, locale)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        {pasted && pasted.unmatched.length > 0 && (
          <Callout tone="warn" title={t('fin.entry.unmatched', { count: pasted.unmatched.length })}>
            {pasted.unmatched.slice(0, 6).join(' · ')}
            {pasted.unmatched.length > 6 && ' …'}
          </Callout>
        )}
      </div>
    </Modal>
  )
}
