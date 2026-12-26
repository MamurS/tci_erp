/** One policyholder's debt: the figures, the bills it is made of, and every
 * contact about it, newest first. */

import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { Badge, COL, DescriptionList, Table, Truncate } from '../../components/ui'
import { EM_DASH, formatAmount, formatDate } from '../../lib/format'
import { useStaffDirectory } from '../data/api'
import { promiseBroken } from './model'
import type { Debtor, Followup } from './model'

export function DebtorDetails({
  debtor: d,
  followups,
  today,
}: {
  debtor: Debtor
  followups: readonly Followup[]
  today: string
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const { data: staff } = useStaffDirectory()
  const money = (v: number) => `${formatAmount(v, locale, 2)} ${d.currency_code}`
  const who = (id: string | null) => {
    const person = id ? staff?.get(id) : undefined
    return person ? (person.full_name ?? person.email) : null
  }
  const heading = 'text-lead font-semibold text-slate-800'
  return (
    <div className="flex flex-col gap-6">
      <DescriptionList
        items={[
          { label: t('receivables.columns.outstanding'), value: money(d.outstanding) },
          {
            label: t('receivables.columns.overdue'),
            value: d.overdue > 0 ? money(d.overdue) : EM_DASH,
          },
          {
            label: t('receivables.columns.oldest'),
            value: d.oldestDays > 0 ? t('receivables.days', { count: d.oldestDays }) : EM_DASH,
          },
        ]}
      />
      <section className="flex flex-col gap-2">
        <h3 className={heading}>{t('receivables.debtors.bills')}</h3>
        <Table columns={[COL.fill, COL.date, COL.days, COL.money]}>
          <thead>
            <tr>
              <th>{t('receivables.columns.document')}</th>
              <th>{t('premium.fields.dueDate')}</th>
              <th className="num">{t('receivables.columns.late')}</th>
              <th className="num">{t('receivables.columns.outstanding')}</th>
            </tr>
          </thead>
          <tbody>
            {d.bills.map((b) => (
              <tr key={b.instalment_id}>
                <td>
                  <Link
                    to={`/policies/${b.policy_id}?tab=premium&instalments=${b.instalment_id}`}
                    className="font-medium text-accent-700 hover:underline"
                  >
                    {b.invoice_number ?? t('receivables.notInvoiced')}
                  </Link>
                  <span className="block text-caption text-slate-500">{b.policy_number}</span>
                </td>
                <td>{formatDate(b.due_date, locale)}</td>
                <td className={`num ${b.days_overdue > 0 ? 'text-neg-600' : ''}`}>
                  {b.days_overdue > 0 ? t('receivables.days', { count: b.days_overdue }) : EM_DASH}
                </td>
                <td className="num">{money(b.outstanding)}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      </section>
      <section className="flex flex-col gap-2">
        <h3 className={heading}>{t('receivables.followup.journal')}</h3>
        {!followups.length ? (
          <p className="text-small text-slate-600">{t('receivables.followup.none')}</p>
        ) : (
          <ol className="divide-y divide-slate-100" data-followups>
            {followups.map((f, i) => (
              <li key={f.id} className="flex flex-col gap-1 py-3 first:pt-0">
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-small text-slate-600">
                  <span className="font-medium text-slate-800">
                    {formatDate(f.contacted_on, locale)} · {t(`receivables.channels.${f.channel}`)}
                  </span>
                  {who(f.created_by) && (
                    <Truncate text={who(f.created_by)!} className="max-w-60" />
                  )}
                  {f.promised_on && (
                    <Badge
                      tone={i === 0 && promiseBroken(f, d.overdue, today) ? 'neg' : 'accent'}
                    >
                      {t('receivables.followup.promised', {
                        date: formatDate(f.promised_on, locale),
                      })}
                    </Badge>
                  )}
                </span>
                <span className="text-body wrap-anywhere whitespace-pre-line text-slate-800">
                  {f.note}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  )
}
