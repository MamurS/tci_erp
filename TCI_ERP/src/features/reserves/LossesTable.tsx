import { useTranslation } from 'react-i18next'

import { COL, LinkRow, SkeletonRows, Table, Truncate } from '../../components/ui'
import { EM_DASH, formatAmount, formatDate } from '../../lib/format'
import type { LossRow } from './model'

const COLUMNS = [COL.code, COL.fill, COL.date, COL.amount, COL.money, COL.amount]

/** One row a loss, in its own currency; null while loading. */
export function LossesTable({ id, rows }: { id: string; rows: readonly LossRow[] | null }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  return (
    <Table id={id} columns={COLUMNS} yields={[2]} stickyHead freezeFirst>
      <thead>
        <tr>
          <th>{t('reserves.columns.claim')}</th>
          <th>{t('reserves.columns.buyer')}</th>
          <th>{t('reserves.columns.lossDate')}</th>
          <th className="num">{t('reserves.basis.statutory')}</th>
          <th className="num">{t('reserves.basis.estimate')}</th>
          <th className="num">{t('reserves.columns.cededEstimate')}</th>
        </tr>
      </thead>
      <tbody>
        {rows === null ? (
          <SkeletonRows columns={COLUMNS.length} />
        ) : (
          rows.map(({ key, line, recovery }) => {
            const plain = (v: number) => (v === 0 ? EM_DASH : formatAmount(v, locale, 2))
            const money = (v: number) => (v === 0 ? EM_DASH : `${formatAmount(v, locale, 2)} ${line.currency_code}`)
            return (
              <LinkRow
                key={key}
                to={line.claim_id ? `/claims/${line.claim_id}` : `/overdues/${line.notification_id}`}
                className="transition-colors hover:bg-slate-50"
              >
                <td className="font-medium text-slate-800 tabular-nums">
                  {line.claim_number ?? t('reserves.claims.overdue')}
                </td>
                <td>
                  <Truncate text={line.buyer ?? EM_DASH} className="max-w-none text-slate-800" />
                  <span className="block text-caption text-slate-500">{line.policy_number}</span>
                </td>
                <td className="text-slate-600">{formatDate(line.loss_date, locale)}</td>
                <td className="num">{plain(line.statutory)}</td>
                <td className="num font-semibold text-slate-800">
                  {money(line.estimate)}
                  <span className="block text-caption font-normal whitespace-normal text-slate-500">
                    {t(`reserves.lineBasis.${line.basis}`)}
                  </span>
                  {recovery > 0 && (
                    <span className="block text-caption font-normal whitespace-normal text-slate-500">
                      {t('reserves.claims.recovery', { amount: money(recovery) })}
                    </span>
                  )}
                </td>
                <td className="num text-slate-600">{plain(line.ceded_estimate)}</td>
              </LinkRow>
            )
          })
        )}
      </tbody>
    </Table>
  )
}
