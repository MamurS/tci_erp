/**
 * What the buyers owe on a day: every buyer of the policy as a row, the
 * amounts typed or taken from an Excel list. One form for the policyholder
 * and for staff entering the list a policyholder sent.
 */

import { useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { FileSpreadsheet, Scale } from 'lucide-react'

import { AmountInput, Button, Callout, DateInput, Field, Modal, parseAmount, Select, Textarea } from '../../components/ui'
import { todayIso } from '../../components/ui/dateEntry'
import { EM_DASH, formatAmount } from '../../lib/format'
import { refusalKey } from '../../lib/refusals'
import { pastedBuyers } from '../requests/packageRows'
import type { PastedBuyer } from '../requests/packageRows'
import { useSendDebtReport } from './api'
import { debtRowProblem, debtsToSend, earliestDay, fillFromList, MAX_DEBT_ROWS, startingRows } from './model'
import type { BuyerDebt, DebtRow } from './model'

export interface DebtPolicy {
  id: string
  policy_number: string
  currency_code: string
  holder?: string
}

export interface DebtReportProps {
  by: 'portal' | 'staff'
  policies: readonly DebtPolicy[]
  debts: readonly BuyerDebt[]
  policyId?: string
  /** The companies a pasted list means, by row. */
  match: (rows: PastedBuyer[]) => Promise<ReadonlyMap<number, { id: string; name: string }>>
  /** A control that adds one buyer who is not on the list yet. */
  picker: (add: (buyer: { id: string; name: string }) => void, policyId: string) => ReactNode
  onClose: () => void
  onSaved?: () => void
}

export function DebtReportModal({ by, policies, debts, policyId: asked, match, picker, onClose, onSaved }: DebtReportProps) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const today = todayIso()
  const first = policies.find((p) => p.id === asked) ?? policies[0]
  const [policyId, setPolicyId] = useState(first?.id ?? '')
  const [asOf, setAsOf] = useState(today)
  const [rows, setRows] = useState<DebtRow[]>(() => startingRows(debts, first?.id ?? ''))
  const [listing, setListing] = useState(false)
  const [text, setText] = useState('')
  const [unknown, setUnknown] = useState<string[]>([])
  const [filling, setFilling] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const send = useSendDebtReport(by)

  const policy = policies.find((p) => p.id === policyId)
  const currency = policy?.currency_code ?? ''
  const pasted = useMemo(() => pastedBuyers(text, 'debts'), [text])
  const ready = debtsToSend(rows)
  const total = ready.reduce((sum, r) => sum + r.outstanding, 0)
  const wrong = rows.some((r) => debtRowProblem(r) !== null)
  const empty = rows.length - ready.length
  const patch = (id: string, change: Partial<DebtRow>) => setRows((all) => all.map((r) => (r.entity_id === id ? { ...r, ...change } : r)))

  const fill = async (list: PastedBuyer[]) => {
    setError(null)
    setFilling(true)
    try {
      const found = await match(list)
      const next = fillFromList(rows, list, (_, i) => found.get(i) ?? null)
      setRows(next.rows)
      setUnknown(next.unknown)
      setListing(false)
      setText('')
    } catch {
      setError(t('portal.list.matchFailed'))
    } finally {
      setFilling(false)
    }
  }

  const read = async (chosen: File | undefined) => {
    if (!chosen) return
    try {
      const { readWorkbook } = await import('../entities/financials/readWorkbook')
      const best = readWorkbook(await chosen.arrayBuffer())
        .map((s) => pastedBuyers(s.text, 'debts'))
        .sort((a, b) => b.length - a.length)[0]
      if (!best?.length) throw new Error('empty')
      await fill(best)
    } catch {
      setError(t('fin.entry.fileFailed'))
    }
  }

  const save = async () => {
    setError(null)
    try {
      await send.mutateAsync({ policyId, asOf, rows: ready })
      onSaved?.()
      onClose()
    } catch (e) {
      setError(t(refusalKey(e)))
    }
  }

  return (
    <Modal
      icon={<Scale />}
      open
      size="form"
      title={t('debt.form.title')}
      description={t('debt.form.description')}
      onClose={onClose}
      status={
        rows.length
          ? `${t('debt.form.filled', { count: ready.length, of: rows.length })} · ${formatAmount(total, locale)} ${currency}`
          : null
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            disabled={!ready.length || wrong || !asOf || ready.length > MAX_DEBT_ROWS}
            loading={send.isPending}
            onClick={() => void save()}
          >
            {t(by === 'portal' ? 'debt.form.send' : 'debt.form.save')}
          </Button>
        </>
      }
    >
      <div className="flex min-w-0 flex-col gap-5" data-debt-form>
        {error && <Callout tone="neg" title={error} />}
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,14rem)]">
          <Field label={t('portal.limits.policy')}>
            <Select
              value={policyId}
              disabled={policies.length < 2}
              onChange={(e) => {
                setPolicyId(e.target.value)
                setRows(startingRows(debts, e.target.value))
                setUnknown([])
              }}
            >
              {policies.map((p) => (
                <option key={p.id} value={p.id}>
                  {[p.holder, p.policy_number, p.currency_code].filter(Boolean).join(' · ')}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('debt.form.asOf')}>
            <DateInput value={asOf} onChange={setAsOf} min={earliestDay(today)} max={today} />
          </Field>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" variant="secondary" aria-expanded={listing} onClick={() => setListing((v) => !v)}>
            <FileSpreadsheet />
            {t('portal.list.open')}
          </Button>
          {empty > 0 && rows.length > 1 && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setRows((all) => all.map((r) => (parseAmount(r.outstanding) === null ? { ...r, outstanding: '0' } : r)))}
            >
              {t('debt.form.restZero')}
            </Button>
          )}
        </div>
        {listing && (
          <div className="rounded-lg bg-accent-50 p-4">
            <Field label={t('portal.list.paste')} hint={t('debt.form.listHint')}>
              <Textarea rows={4} autoFocus value={text} onChange={(e) => setText(e.target.value)} className="font-mono text-caption" />
            </Field>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <Button size="sm" disabled={!pasted.length} loading={filling} onClick={() => void fill(pasted)}>
                {t('debt.form.fill', { count: pasted.length })}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => file.current?.click()}>
                {t('fin.entry.openFile')}
              </Button>
              {text.trim() && !pasted.length && <span className="text-small text-warn-500">{t('requests.edit.pasteNone')}</span>}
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
            </div>
          </div>
        )}
        {unknown.length > 0 && (
          <Callout tone="warn" title={t('debt.form.unknown', { count: unknown.length })}>
            {unknown.join(', ')}
          </Callout>
        )}

        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className={`${ROW} hidden bg-slate-50 py-2 text-caption font-semibold text-slate-600 sm:grid`}>
            <span>{t('limits.fields.buyer')}</span>
            <span className="text-right">{t('debt.columns.limit')}</span>
            <span className="text-right">{t('debt.columns.owed')}</span>
            <span className="text-right">{t('debt.form.overdue')}</span>
          </div>
          {rows.map((r) => {
            const problem = debtRowProblem(r)
            const owed = parseAmount(r.outstanding)
            const over = owed !== null && r.limit !== null && owed > r.limit
            return (
              <div key={r.entity_id} data-debt-row className={`${ROW} grid items-start border-t border-slate-100 py-3 first:border-t-0`}>
                <div className="min-w-0 phone:col-span-2 sm:py-2">
                  <p className="text-body font-medium wrap-anywhere text-slate-800">{r.name}</p>
                  {r.last !== null && (
                    <p className="text-caption text-slate-500">{t('debt.form.last', { amount: `${formatAmount(r.last, locale, 0)} ${currency}` })}</p>
                  )}
                </div>
                <p className="num text-slate-600 phone:col-span-2 sm:py-2 sm:text-right">
                  <span className="mr-2 text-caption text-slate-500 sm:hidden">{t('debt.columns.limit')}</span>
                  {r.limit === null ? EM_DASH : formatAmount(r.limit, locale, 0)}
                </p>
                <Cell label={t('debt.columns.owed')}>
                  <AmountInput
                    value={r.outstanding}
                    onChange={(outstanding) => patch(r.entity_id, { outstanding })}
                    aria-label={`${t('debt.columns.owed')}: ${r.name}`}
                  />
                  {over && <p className="mt-1 text-right text-caption text-warn-500">{t('debt.form.aboveLimit')}</p>}
                </Cell>
                <Cell label={t('debt.form.overdue')}>
                  <AmountInput
                    value={r.overdue}
                    onChange={(overdue) => patch(r.entity_id, { overdue })}
                    aria-label={`${t('debt.form.overdue')}: ${r.name}`}
                  />
                  {problem && <p className="mt-1 text-right text-caption text-neg-500">{t(`debt.form.problems.${problem}`)}</p>}
                </Cell>
              </div>
            )
          })}
          {!rows.length && <p className="px-4 py-4 text-small text-slate-600">{t('debt.form.noBuyers')}</p>}
        </div>
        <Field label={t('debt.form.add')}>
          {picker(
            (buyer) =>
              setRows((all) =>
                all.some((r) => r.entity_id === buyer.id)
                  ? all
                  : [...all, { entity_id: buyer.id, name: buyer.name, limit: null, last: null, outstanding: '', overdue: '' }],
              ),
            policyId,
          )}
        </Field>
        {empty > 0 && ready.length > 0 && <p className="text-small text-slate-600">{t('debt.form.emptyNote')}</p>}
      </div>
    </Modal>
  )
}

const ROW = 'gap-x-4 gap-y-2 px-4 grid-cols-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,9rem)_minmax(0,11rem)_minmax(0,11rem)]'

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
