import { useTranslation } from 'react-i18next'

import { COL, LinkRow, SkeletonRows, Table, Truncate } from '../../components/ui'
import { EM_DASH, formatAmount } from '../../lib/format'
import { BASES } from './model'
import type { PolicyRow } from './model'

const COLUMNS = [COL.fill, COL.amount, COL.amount, COL.amount, COL.amount, COL.amount, COL.amount]

/** One row a policy, in its currency; null while loading. */
export function PoliciesTable({ id, rows }: { id: string; rows: readonly PolicyRow[] | null }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const money = (v: number) => (v === 0 ? EM_DASH : formatAmount(v, locale, 2))
  return (
    <Table id={id} columns={COLUMNS} yields={[2, 1]} stickyHead freezeFirst>
      <thead>
        <tr>
          <th>{t('reserves.columns.policy')}</th>
          <th className="num">{t('reserves.columns.written')}</th>
          <th className="num">{t('reserves.columns.earned')}</th>
          {(['unearned', 'ibnr'] as const).map((c) =>
            BASES.map((b) => (
              <th key={c + b} className="num">
                {t(`reserves.short.${c}`)}
                <span className="block font-normal">{t(`reserves.basis.${b}`)}</span>
              </th>
            )),
          )}
        </tr>
      </thead>
      <tbody>
        {rows === null ? (
          <SkeletonRows columns={COLUMNS.length} />
        ) : (
          rows.map((r) => (
            <LinkRow key={r.policy_id} to={`/policies/${r.policy_id}`} className="transition-colors hover:bg-slate-50">
              <td>
                <span className="block font-medium text-slate-800 tabular-nums">
                  {r.policy_number} · {r.currency_code}
                </span>
                <Truncate text={r.policyholder} className="max-w-none text-caption text-slate-500" />
              </td>
              <td className="num">{money(r.written)}</td>
              <td className="num">{money(r.earned)}</td>
              <td className="num">{money(r.unearned.statutory)}</td>
              <td className="num">{money(r.unearned.estimate)}</td>
              <td className="num">{money(r.ibnr.statutory)}</td>
              <td className="num">{money(r.ibnr.estimate)}</td>
            </LinkRow>
          ))
        )}
      </tbody>
    </Table>
  )
}
