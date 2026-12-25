/** The lines of a technical account by item: what each policy or claim adds
 * since the last account, in its own currency and in the treaty's. */

import { Fragment } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { COL, Table } from '../../components/ui'
import { EM_DASH, formatAmount } from '../../lib/format'
import { groupLines, signOf, totalsOf } from './accounts'
import type { AccountLine } from './accounts'

const COLUMNS = [COL.fill, COL.money, COL.money, COL.money, COL.money]

export function LinesTable({
  lines,
  currency,
  linked = true,
}: {
  lines: readonly AccountLine[]
  currency: string
  /** Inside a dialog the objects are named, not linked. */
  linked?: boolean
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const totals = totalsOf(lines)
  const own = (v: number, l: AccountLine) => `${formatAmount(v, locale, 2)} ${l.currency_code}`
  const signed = (l: AccountLine) =>
    l.amount_treaty === null ? EM_DASH : formatAmount(signOf(l.item) * l.amount_treaty, locale, 2)
  return (
    <Table columns={COLUMNS} yields={[2, 1]}>
      <thead>
        <tr>
          <th>{t('reinsurance.columns.line')}</th>
          <th className="num">{t('reinsurance.columns.toDate')}</th>
          <th className="num">{t('reinsurance.columns.previous')}</th>
          <th className="num">{t('reinsurance.columns.thisAccount')}</th>
          <th className="num">{t('reinsurance.columns.inBalance', { currency })}</th>
        </tr>
      </thead>
      <tbody>
        {groupLines(lines).map((g) => (
          <Fragment key={g.item}>
            <tr className="bg-slate-50" data-group={g.item}>
              <td className="font-semibold whitespace-normal text-slate-800">
                {t(`reinsurance.items.${g.item}`)}
              </td>
              <td />
              <td />
              <td />
              <td className="num font-semibold text-slate-800">
                {formatAmount(signOf(g.item) * totals[g.item], locale, 2)}
              </td>
            </tr>
            {g.lines.map((l, i) => (
              <tr key={i}>
                <td>
                  <LineName line={l} linked={linked} />
                </td>
                <td className="num">{own(l.to_date, l)}</td>
                <td className="num text-slate-500">{own(l.previous, l)}</td>
                <td className="num">{own(l.amount, l)}</td>
                <td className="num">{signed(l)}</td>
              </tr>
            ))}
          </Fragment>
        ))}
      </tbody>
    </Table>
  )
}

function LineName({ line, linked }: { line: AccountLine; linked: boolean }) {
  const { t } = useTranslation()
  const [to, name] = line.claim_id
    ? [`/claims/${line.claim_id}`, line.claim_number]
    : line.policy_id
      ? [`/policies/${line.policy_id}`, line.policy_number]
      : [null, null]
  const second = line.description ?? line.entity_name
  return (
    <span className="block min-w-0 whitespace-normal">
      {name &&
        (linked && to ? (
          <Link to={to} className="font-medium text-accent-700 hover:underline">
            {name}
          </Link>
        ) : (
          <span className="font-medium text-slate-800">{name}</span>
        ))}
      <span className={name ? 'block text-caption text-slate-600' : 'text-slate-800'}>
        {second ?? (name ? '' : t('reinsurance.accounts.wholeTreaty'))}
      </span>
    </span>
  )
}
