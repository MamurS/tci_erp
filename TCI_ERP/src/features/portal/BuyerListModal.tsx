/**
 * A list of buyers from Excel: limits asked for, or the turnover of a period.
 * Pasted or opened as a file, every row is checked against the registry and
 * shown with what will happen to it; nothing is sent before that.
 */

import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FileDown, FileSpreadsheet } from 'lucide-react'

import { Badge, Button, Callout, COL, Field, Modal, Select, Table, Textarea } from '../../components/ui'
import { EM_DASH, formatAmount } from '../../lib/format'
import { normalizeSearch } from '../../lib/pageSearch'
import { refusalKey } from '../../lib/refusals'
import { pastedBuyers } from '../requests/packageRows'
import { clientCoverRefusal } from '../risk/integration'
import { useMatchBuyers, useMyLimitRequests, useRequestLimits, useSaveClientLines } from './api'
import type { LimitListAnswer } from './api'
import { checkRows, MAX_ROWS, willBeSent } from './buyerList'
import type { CheckedRow, RowState } from './buyerList'
import { clientRequestOpen } from './requestChanges'
import type { ClientPolicy } from './types'

const TONE: Record<RowState, 'pos' | 'accent' | 'warn'> = {
  ready: 'pos',
  identify: 'accent',
  amount: 'warn',
  twice: 'warn',
  open: 'warn',
  unknown: 'warn',
}

type Props = { onClose: () => void } & (
  | { kind: 'limits'; policies: ClientPolicy[] }
  | { kind: 'declaration'; declarationId: string; currency: string; period: string }
)

export function BuyerListModal(props: Props) {
  const { kind, onClose } = props
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const file = useRef<HTMLInputElement>(null)
  const [policyId, setPolicyId] = useState(props.kind === 'limits' ? (props.policies[0]?.id ?? '') : '')
  const [text, setText] = useState('')
  const [failed, setFailed] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [answers, setAnswers] = useState<{ row: CheckedRow; answer: LimitListAnswer }[] | null>(null)
  const { data: requests } = useMyLimitRequests()
  const askLimits = useRequestLimits()
  const saveLines = useSaveClientLines()

  const policy = props.kind === 'limits' ? props.policies.find((p) => p.id === policyId) : undefined
  const currency = props.kind === 'limits' ? (policy?.currency_code ?? '') : props.currency
  const rows = useMemo(() => pastedBuyers(text), [text])
  const asked = useMemo(() => rows.map((r) => ({ name: r.name, registration_number: r.registrationNumber })), [rows])
  const matched = useMatchBuyers(asked)
  const open = useMemo(() => {
    const mine = (requests ?? []).filter((r) => r.policy_id === policyId && (r.status === 'draft' || clientRequestOpen(r.status)))
    return {
      ids: new Set(mine.flatMap((r) => (r.buyer_id ? [r.buyer_id] : []))),
      names: new Set(mine.flatMap((r) => (r.proposed_name ? [normalizeSearch(r.proposed_name)] : []))),
    }
  }, [requests, policyId])
  const checked = matched.data ? checkRows(kind, rows, matched.data, open) : []
  const ready = checked.filter(willBeSent)
  const tooMany = rows.length > MAX_ROWS[kind]
  const settled = matched.isSuccess && !matched.isPlaceholderData && !matched.isFetching
  const total = ready.reduce((sum, r) => sum + (r.amount ?? 0), 0)

  const read = async (chosen: File | undefined) => {
    if (!chosen) return
    setFailed(false)
    try {
      const { readWorkbook } = await import('../entities/financials/readWorkbook')
      const sheets = readWorkbook(await chosen.arrayBuffer())
      // the sheet that holds most buyers
      const best = sheets.map((s) => ({ s, n: pastedBuyers(s.text).length })).sort((a, b) => b.n - a.n)[0]
      if (!best?.n) throw new Error('empty')
      setText(best.s.text)
    } catch {
      setFailed(true)
    }
  }

  const template = async () => {
    const { exportRowsToExcel } = await import('../../lib/exportTable')
    const heads = [t('portal.list.buyer'), t('portal.limits.registrationNumber'), t(`portal.list.amount.${kind}`)]
    exportRowsToExcel(kind === 'limits' ? [...heads, t('portal.limits.paymentTermsDays')] : heads, [], `${t(`portal.list.file.${kind}`)}.xlsx`)
  }

  const send = async () => {
    setError(null)
    try {
      if (props.kind === 'declaration') {
        await saveLines.mutateAsync({
          declarationId: props.declarationId,
          rows: ready.map((r) => ({ entity_id: r.company!.id, turnover: r.amount! })),
        })
        onClose()
        return
      }
      const given = await askLimits.mutateAsync({
        policyId,
        rows: ready.map((r) => ({
          entity_id: r.company?.id ?? null,
          proposed_name: r.company ? null : r.name,
          registration_number: r.company ? null : r.registrationNumber,
          amount: r.amount!,
          payment_terms_days: r.days,
        })),
      })
      setAnswers(given.map((answer) => ({ row: ready[answer.ord - 1]!, answer })))
    } catch (e) {
      setError(t(refusalKey(e)))
    }
  }

  if (answers) {
    const refused = answers.filter((a) => a.answer.kind === 'refused')
    return (
      <Modal
        icon={<FileSpreadsheet />}
        open
        title={t('portal.list.title.limits')}
        onClose={onClose}
        footer={<Button onClick={onClose}>{t('common.close')}</Button>}
      >
        <div className="flex min-w-0 flex-col gap-4" data-list-answer>
          <Callout tone="pos" title={t('portal.list.sent', { count: answers.length - refused.length })}>
            {t('portal.list.sentHint')}
          </Callout>
          {refused.length > 0 && (
            <Callout tone="warn" title={t('portal.list.refused', { count: refused.length })}>
              <ul className="mt-1 flex flex-col gap-1">
                {refused.map(({ row, answer }) => (
                  <li key={answer.ord}>
                    <span className="font-medium">{row.company?.name ?? row.name}</span>
                    {' — '}
                    {t(
                      clientCoverRefusal({ message: answer.reason, code: 'P0001' }) ??
                        (answer.reason === 'already_open' ? 'portal.list.states.open' : 'portal.limits.requestRefused'),
                    )}
                  </li>
                ))}
              </ul>
            </Callout>
          )}
        </div>
      </Modal>
    )
  }

  return (
    <Modal
      icon={<FileSpreadsheet />}
      open
      size="form"
      title={t(`portal.list.title.${kind}`)}
      description={props.kind === 'declaration' ? props.period : undefined}
      onClose={onClose}
      status={
        tooMany
          ? t('portal.list.tooMany', { count: MAX_ROWS[kind] })
          : rows.length
            ? `${t('portal.list.count', { count: ready.length, of: rows.length })} · ${formatAmount(total, locale)} ${currency}`
            : null
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            disabled={!ready.length || !settled || tooMany}
            loading={askLimits.isPending || saveLines.isPending}
            onClick={() => void send()}
          >
            {t(`portal.list.send.${kind}`, { count: ready.length })}
          </Button>
        </>
      }
    >
      <div className="flex min-w-0 flex-col gap-4" data-buyer-list>
        {error && <Callout tone="neg" title={error} />}
        {props.kind === 'limits' && props.policies.length > 1 && (
          <Field label={t('portal.limits.policy')}>
            <Select value={policyId} onChange={(e) => setPolicyId(e.target.value)}>
              {props.policies.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.policy_number} ({p.currency_code})
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label={t('portal.list.paste')} hint={t(`portal.list.hint.${kind}`)}>
          <Textarea rows={rows.length ? 3 : 6} autoFocus value={text} onChange={(e) => setText(e.target.value)} className="font-mono text-caption" />
        </Field>
        <div className="flex flex-wrap gap-3">
          <Button size="sm" variant="secondary" onClick={() => file.current?.click()}>
            <FileSpreadsheet />
            {t('fin.entry.openFile')}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => void template()}>
            <FileDown />
            {t('portal.list.template')}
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
        </div>
        {failed && <Callout tone="neg" title={t('fin.entry.fileFailed')} />}
        {text.trim() && !rows.length && <Callout tone="warn" title={t('requests.edit.pasteNone')} />}
        {matched.isError && <Callout tone="neg" title={t('portal.list.matchFailed')} />}
        {checked.length > 0 && (
          <Table dense columns={[COL.fill, COL.money, ...(kind === 'limits' ? [COL.days] : []), '15rem']}>
            <thead>
              <tr>
                <th>{t('portal.list.buyer')}</th>
                <th className="num">{t(`portal.list.amount.${kind}`)}</th>
                {kind === 'limits' && <th className="num">{t('requests.edit.days')}</th>}
                <th>{t('portal.limits.status')}</th>
              </tr>
            </thead>
            <tbody>
              {checked.map((r, i) => (
                <tr key={i} className={willBeSent(r) ? '' : 'text-slate-500'}>
                  <td>
                    <span className="block font-medium wrap-anywhere whitespace-normal">{r.company?.name ?? r.name}</span>
                    {r.registrationNumber && <span className="block text-caption tabular-nums text-slate-500">{r.registrationNumber}</span>}
                  </td>
                  <td className="num">{r.amount === null ? EM_DASH : `${formatAmount(r.amount, locale)} ${currency}`}</td>
                  {kind === 'limits' && <td className="num">{r.days ?? EM_DASH}</td>}
                  <td>
                    <Badge tone={TONE[r.state]}>{t(`portal.list.states.${r.state}`)}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </div>
    </Modal>
  )
}
