/**
 * A technical account before it is sent: the period, the lines the database
 * worked out for it, whatever else was agreed, and beside them the balance
 * with each reinsurer's part. Issued, it never changes.
 */

import { FileSpreadsheet, Plus, ReceiptText, Trash2, WalletCards } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  AmountInput,
  Button,
  Callout,
  DateInput,
  Field,
  Input,
  Modal,
  Spinner,
  Textarea,
} from '../../components/ui'
import { todayIso } from '../../components/ui/dateEntry'
import { formatAmount, formatDate, formatPercent } from '../../lib/format'
import { refusalOr } from '../../lib/optimistic'
import { FormSection } from '../policies/terms/TermsFields'
import { directionOf, otherLines, signOf, splitBalance, totalsOf } from './accounts'
import type { AccountItem, OtherItem } from './accounts'
import { useAccountPreview, useIssueAccount, useNextPeriod, useTreaties } from './api'
import { LinesTable } from './LinesTable'

const shift = (iso: string, days: number) => {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export function IssueAccountModal({
  treatyId,
  onClose,
  onIssued,
}: {
  treatyId: string
  onClose: () => void
  onIssued: (id: string) => void
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const today = todayIso()
  const treaty = useTreaties().data?.find((r) => r.id === treatyId)
  const { data: period } = useNextPeriod(treatyId)
  const [chosen, setChosen] = useState<string | null>(null)
  const [dueOn, setDueOn] = useState(shift(today, 30))
  const [other, setOther] = useState<OtherItem[]>([])
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const issue = useIssueAccount()

  const yesterday = shift(today, -1)
  const to = chosen ?? (period ? (period.period_to < yesterday ? period.period_to : yesterday) : '')
  const { data: lines, isFetching } = useAccountPreview(treatyId, to)
  const currency = treaty?.currency_code ?? ''
  const extra = otherLines(other, currency)
  const all = [...(lines ?? []), ...(extra ?? [])]
  const totals = totalsOf(all)
  const tooEarly = !!period && period.period_from > yesterday
  const ready =
    !!period &&
    !tooEarly &&
    !!lines &&
    !isFetching &&
    extra !== null &&
    !!dueOn &&
    !totals.missingRates.length
  const money = (v: number) => `${formatAmount(v, locale, 2)} ${currency}`

  const submit = async () => {
    setError(null)
    try {
      const id = await issue.mutateAsync({
        treatyId,
        to,
        dueOn,
        other: (extra ?? []).map((l) => ({ description: l.description!, amount: l.amount })),
        note: note.trim(),
      })
      onClose()
      onIssued(id)
    } catch (failure) {
      setError(refusalOr(failure, 'common.saveFailed'))
    }
  }

  return (
    <Modal
      open
      size="studio"
      flush
      icon={<ReceiptText />}
      title={t('reinsurance.issue.title')}
      description={treaty?.name}
      unsaved={other.length > 0 || note !== ''}
      onClose={onClose}
      status={
        error ? (
          <span role="alert" className="font-medium text-danger-700">
            {t(error)}
          </span>
        ) : (
          t(extra === null ? 'reinsurance.issue.otherHalf' : 'reinsurance.issue.final')
        )
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button onClick={() => void submit()} loading={issue.isPending} disabled={!ready}>
            {t('reinsurance.issue.confirm')}
          </Button>
        </>
      }
    >
      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,calc(24rem*var(--ui-text,1)))] lg:overflow-hidden">
        <div className="scrollbar-thin flex min-w-0 flex-col gap-4 bg-canvas p-4 sm:p-6 lg:min-h-0 lg:overflow-y-auto">
          {tooEarly && (
            <Callout
              tone="info"
              title={t('reinsurance.issue.tooEarly', {
                date: formatDate(period.period_from, locale),
              })}
            />
          )}
          {totals.missingRates.length > 0 && (
            <Callout
              tone="warn"
              title={t('reinsurance.issue.missingRates', {
                currencies: totals.missingRates.join(', '),
              })}
            />
          )}
          <FormSection icon={<ReceiptText />} title={t('reinsurance.issue.period')}>
            <div className="grid items-start gap-4 sm:grid-cols-3">
              <Field label={t('reinsurance.issue.from')} hint={t('reinsurance.issue.fromHint')}>
                <Input
                  value={period ? formatDate(period.period_from, locale) : ''}
                  readOnly
                  disabled
                />
              </Field>
              <Field label={t('reinsurance.issue.to')}>
                <DateInput
                  value={to}
                  onChange={setChosen}
                  min={period?.period_from}
                  max={yesterday}
                />
              </Field>
              <Field label={t('reinsurance.issue.dueOn')}>
                <DateInput value={dueOn} onChange={setDueOn} min={today} />
              </Field>
            </div>
          </FormSection>

          <FormSection
            icon={<FileSpreadsheet />}
            title={t('reinsurance.issue.lines')}
            hint={t('reinsurance.issue.linesHint')}
          >
            {!lines ? (
              tooEarly ? null : (
                <Spinner label={t('common.loading')} />
              )
            ) : lines.length === 0 ? (
              <p className="text-small text-slate-600">{t('reinsurance.issue.noLines')}</p>
            ) : (
              <LinesTable lines={lines} currency={currency} linked={false} />
            )}
          </FormSection>

          <FormSection
            icon={<WalletCards />}
            title={t('reinsurance.items.other')}
            hint={t('reinsurance.issue.otherHint')}
          >
            {other.map((o, i) => (
              <div
                key={i}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3 sm:grid-cols-[minmax(0,1fr)_14rem_auto]"
              >
                <Field
                  label={t('reinsurance.issue.otherName')}
                  className="col-span-2 sm:col-span-1"
                >
                  <Input
                    value={o.description}
                    maxLength={300}
                    onChange={(e) =>
                      setOther(
                        other.map((x, k) => (k === i ? { ...x, description: e.target.value } : x)),
                      )
                    }
                  />
                </Field>
                <Field label={t('reinsurance.issue.otherAmount')}>
                  <AmountInput
                    value={o.amount}
                    suffix={currency}
                    decimals={2}
                    allowNegative
                    onChange={(amount) =>
                      setOther(other.map((x, k) => (k === i ? { ...x, amount } : x)))
                    }
                  />
                </Field>
                <Button
                  variant="ghost"
                  aria-label={t('reinsurance.issue.otherRemove')}
                  title={t('reinsurance.issue.otherRemove')}
                  onClick={() => setOther(other.filter((_, k) => k !== i))}
                >
                  <Trash2 />
                </Button>
              </div>
            ))}
            <div>
              <Button
                variant="secondary"
                onClick={() => setOther([...other, { description: '', amount: '' }])}
              >
                <Plus />
                {t('reinsurance.issue.otherAdd')}
              </Button>
            </div>
          </FormSection>
          <Field label={t('reinsurance.fields.notes')}>
            <Textarea
              rows={2}
              value={note}
              maxLength={1000}
              onChange={(e) => setNote(e.target.value)}
            />
          </Field>
        </div>
        <aside
          data-account-balance
          className="scrollbar-thin flex min-w-0 flex-col gap-6 border-t border-slate-200 p-4 sm:p-6 lg:min-h-0 lg:overflow-y-auto lg:border-t-0 lg:border-l"
        >
          <div>
            <p className="text-small text-slate-600">{t('reinsurance.columns.balance')}</p>
            <p className="font-display text-headline font-bold text-slate-900 tabular-nums">
              {money(Math.abs(totals.balance))}
            </p>
            <p className="text-small text-slate-600">
              {t(`reinsurance.direction.${directionOf(totals.balance)}`)}
            </p>
          </div>
          <dl className="flex flex-col gap-2 text-small">
            {(['premium', 'commission', 'claim_paid', 'recovery', 'other'] as AccountItem[])
              .filter((k) => totals[k] !== 0)
              .map((k) => (
                <div key={k} className="flex items-baseline justify-between gap-4">
                  <dt className="text-slate-600">{t(`reinsurance.items.${k}`)}</dt>
                  <dd className="font-medium text-slate-800 tabular-nums">
                    {formatAmount(signOf(k) * totals[k], locale, 2)}
                  </dd>
                </div>
              ))}
          </dl>
          {treaty && totals.balance !== 0 && (
            <div>
              <h3 className="mb-3 text-body font-semibold text-slate-800">
                {t('reinsurance.issue.shares')}
              </h3>
              <dl className="flex flex-col gap-3 text-small">
                {splitBalance(totals.balance, treaty.participants).map((p) => (
                  <div
                    key={p.entity_id}
                    className="flex flex-wrap items-baseline justify-between gap-x-4"
                  >
                    <dt className="text-slate-600">
                      {p.name} · {formatPercent(p.share_pct / 100, locale)}
                    </dt>
                    <dd className="font-medium text-slate-800 tabular-nums">
                      {money(Math.abs(p.part))}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </aside>
      </div>
    </Modal>
  )
}
