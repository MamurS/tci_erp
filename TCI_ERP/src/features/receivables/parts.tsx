/** Shared pieces of the premium receivables: a debt by age as one bar, the
 * state of a statement, its lines. */

import { useTranslation } from 'react-i18next'

import { Badge, COL, Table, Truncate } from '../../components/ui'
import type { BadgeTone } from '../../components/ui'
import { EM_DASH, formatAmount, formatDate } from '../../lib/format'
import { BUCKETS, BUCKET_FILL, owedBy, runningBalances } from './model'
import type { Ages, StatementFigures, StatementStatus } from './model'

/** The debt as one bar, the youngest part first. */
export function AgeBar({ ages, currency }: { ages: Ages; currency: string }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const parts = BUCKETS.filter((b) => ages[b] > 0)
  const words = parts
    .map((b) => `${t(`receivables.buckets.${b}`)}: ${formatAmount(ages[b], locale)} ${currency}`)
    .join(' · ')
  return (
    <span
      role="img"
      aria-label={words}
      title={words}
      className="flex h-2 w-full min-w-24 gap-0.5 overflow-hidden rounded-full"
    >
      {parts.map((b) => (
        <span
          key={b}
          className={`${BUCKET_FILL[b]} min-w-1`}
          style={{ flexGrow: ages[b], flexBasis: 0 }}
        />
      ))}
    </span>
  )
}

const TONE: Record<StatementStatus, BadgeTone> = {
  issued: 'accent',
  confirmed: 'pos',
  disputed: 'neg',
  cancelled: 'neutral',
}
export function StatementBadge({ status }: { status: StatementStatus }) {
  const { t } = useTranslation()
  return <Badge tone={TONE[status]}>{t(`receivables.statuses.${status}`)}</Badge>
}

/** A balance with whose money it is, never a bare minus. */
export function BalanceWords({
  value,
  currency,
  client = false,
}: {
  value: number
  currency: string
  /** In the portal «we» would read as the policyholder. */
  client?: boolean
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  return (
    <>
      <span className="font-semibold text-slate-800 tabular-nums">
        {formatAmount(Math.abs(value), locale, 2)} {currency}
      </span>
      <span className="block text-caption font-normal text-slate-600">
        {t(`receivables.${client ? 'owedByClient' : 'owedBy'}.${owedBy(value)}`)}
      </span>
    </>
  )
}

const LINE_COLUMNS = [COL.date, COL.fill, COL.amount, COL.amount, COL.amount]

/** Everything billed and received in the period, with the balance after each. */
export function LedgerTable({ figures, from }: { figures: StatementFigures; from: string }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const money = (v: number) => (v === 0 ? EM_DASH : formatAmount(v, locale, 2))
  const balances = runningBalances(figures)
  const total = 'bg-slate-50 font-semibold text-slate-800'
  return (
    <Table columns={LINE_COLUMNS}>
      <thead>
        <tr>
          <th>{t('receivables.columns.date')}</th>
          <th>{t('receivables.columns.document')}</th>
          <th className="num">{t('receivables.columns.billed')}</th>
          <th className="num">{t('receivables.columns.received')}</th>
          <th className="num">{t('receivables.columns.balance')}</th>
        </tr>
      </thead>
      <tbody>
        <tr className={total}>
          <td>{formatDate(from, locale)}</td>
          <td>{t('receivables.statement.opening')}</td>
          <td className="num" />
          <td className="num" />
          <td className="num">{formatAmount(figures.opening, locale, 2)}</td>
        </tr>
        {figures.lines.map((l, i) => (
          <tr key={i}>
            <td>{formatDate(l.on, locale)}</td>
            <td>
              <Truncate
                text={[t(`receivables.lineKinds.${l.kind}`), l.document].filter(Boolean).join(' ')}
                className="max-w-none text-slate-800"
              />
              <span className="block text-caption text-slate-500">{l.policy_number}</span>
            </td>
            <td className="num">{money(l.debit)}</td>
            <td className="num">{money(l.credit)}</td>
            <td className="num">{formatAmount(balances[i] ?? 0, locale, 2)}</td>
          </tr>
        ))}
        <tr className={total}>
          <td />
          <td>{t('receivables.statement.closing')}</td>
          <td className="num">{money(figures.debit)}</td>
          <td className="num">{money(figures.credit)}</td>
          <td className="num">{formatAmount(figures.closing, locale, 2)}</td>
        </tr>
      </tbody>
    </Table>
  )
}

