/** The reserve by component on one basis: all of it, the reinsurers' part,
 * ours — and how ours moved since an earlier calculation. */

import { useTranslation } from 'react-i18next'

import { COL, Table } from '../../components/ui'
import { EM_DASH, formatAmount } from '../../lib/format'
import { COMPONENTS, figureOf, totalOf } from './model'
import type { Basis, ComponentSum, Figure } from './model'

export function ComponentsTable({
  sums,
  basis,
  previous,
}: {
  sums: readonly ComponentSum[]
  basis: Basis
  /** The calculation to compare with; without one the column is not drawn. */
  previous?: readonly ComponentSum[]
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const total = totalOf(sums, basis)
  const widest = Math.max(1, ...COMPONENTS.map((c) => figureOf(sums, c, basis).gross))
  const money = (v: number) => (Math.round(v) === 0 ? EM_DASH : formatAmount(v, locale, 0))
  const cells = (now: Figure, before: Figure | null) => (
    <>
      <td className="num">{money(now.gross)}</td>
      <td className="num text-slate-600">{money(now.ceded)}</td>
      <td className="num font-semibold text-slate-800">{money(now.net)}</td>
      {before && <td className="num text-slate-600">{change(now.net - before.net, locale)}</td>}
    </>
  )
  const recovery = figureOf(sums, 'recovery', basis)
  return (
    <div className="flex flex-col gap-3">
      <Table
        columns={[COL.fill, COL.amount, COL.amount, COL.amount, ...(previous ? [COL.amount] : [])]}
        yields={previous ? [4, 2] : [2]}
      >
        <thead>
          <tr>
            <th>{t('reserves.columns.component')}</th>
            <th className="num">{t('reserves.columns.gross')}</th>
            <th className="num">{t('reserves.columns.ceded')}</th>
            <th className="num">{t('reserves.columns.net')}</th>
            {previous && <th className="num">{t('reserves.columns.change')}</th>}
          </tr>
        </thead>
        <tbody>
          {COMPONENTS.map((c) => {
            const f = figureOf(sums, c, basis)
            return (
              <tr key={c} data-component={c}>
                <td className="whitespace-normal">
                  <span className="block font-medium text-slate-800">{t(`reserves.components.${c}`)}</span>
                  <span className="block text-caption text-slate-600">{t(`reserves.explain.${basis}.${c}`)}</span>
                  <span aria-hidden className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-slate-100">
                    <span className="bg-accent-500" style={{ width: `${(f.net / widest) * 100}%` }} />
                    <span className="bg-accent-200" style={{ width: `${(f.ceded / widest) * 100}%` }} />
                  </span>
                </td>
                {cells(f, previous ? figureOf(previous, c, basis) : null)}
              </tr>
            )
          })}
          <tr className="bg-slate-50 font-semibold" data-component="total">
            <td className="text-slate-800">{t('reserves.columns.total')}</td>
            {cells(total, previous ? totalOf(previous, basis) : null)}
          </tr>
        </tbody>
      </Table>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-caption text-slate-600">
        <ul className="flex flex-wrap gap-x-5 gap-y-1">
          <li className="flex items-center gap-2">
            <span aria-hidden className="size-3 rounded-full bg-accent-500" />
            {t('reserves.columns.net')}
          </li>
          <li className="flex items-center gap-2">
            <span aria-hidden className="size-3 rounded-full bg-accent-200" />
            {t('reserves.columns.ceded')}
          </li>
        </ul>
        {recovery.gross > 0 && (
          <span>{t('reserves.recoveryApart', { amount: `${formatAmount(recovery.net, locale, 0)} UZS` })}</span>
        )}
      </div>
    </div>
  )
}

/** A move reads with its sign; more reserve is neither good nor bad. */
function change(v: number, locale: string): string {
  if (Math.round(v) === 0) return EM_DASH
  return `${v > 0 ? '+' : '−'}${formatAmount(Math.abs(v), locale, 0)}`
}
