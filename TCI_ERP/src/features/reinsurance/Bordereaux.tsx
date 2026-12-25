/** What was sent with the account: the risks the treaty carried and the claims
 * on it, frozen on the day of issue; each goes to Excel as it stands. */

import { Download } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button, COL, Card, SectionTitle, Table, Truncate } from '../../components/ui'
import { EM_DASH, formatAmount, formatDate, formatPercent } from '../../lib/format'
import type { Account } from './accounts'

export function Bordereaux({ account }: { account: Account }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const risks = account.bordereaux.risks ?? []
  const losses = account.bordereaux.losses ?? []
  const money = (v: number | null, currency: string) =>
    v === null ? EM_DASH : `${formatAmount(v, locale, 2)} ${currency}`
  const save = async (
    name: 'risks' | 'losses',
    headings: string[],
    rows: (string | number | null)[][],
  ) => {
    const { exportRowsToExcel } = await import('../../lib/exportTable')
    exportRowsToExcel(headings, rows, `${account.account_number}_${name}.xlsx`)
  }
  const c = (key: string) => t(`reinsurance.bordereaux.${key}`)
  return (
    <div className="flex flex-col gap-6">
      {account.kind !== 'stop_loss' && (
        <section>
          <SectionTitle
            className="mb-3"
            hint={t('reinsurance.bordereaux.risksHint', {
              date: formatDate(account.issued_at, locale),
            })}
            actions={
              risks.length > 0 && (
                <Button
                  variant="secondary"
                  onClick={() =>
                    void save(
                      'risks',
                      [
                        'buyer',
                        'country',
                        'policy',
                        'policyholder',
                        'limit',
                        'currency',
                        'insured',
                        'terms',
                        'liability',
                        'ceded',
                      ].map(c),
                      risks.map((r) => [
                        r.buyer,
                        r.country_code,
                        r.policy_number,
                        r.policyholder,
                        r.limit,
                        r.currency_code,
                        r.insured_percentage,
                        r.payment_terms_days,
                        r.liability,
                        r.ceded,
                      ]),
                    )
                  }
                >
                  <Download />
                  Excel
                </Button>
              )
            }
          >
            {c('risks')}
          </SectionTitle>
          {risks.length === 0 ? (
            <Card className="px-5 py-4 text-small text-slate-600">{c('noRisks')}</Card>
          ) : (
            <Table columns={[COL.fill, COL.money, COL.count, COL.money, COL.money]}>
              <thead>
                <tr>
                  <th>{c('buyer')}</th>
                  <th className="num">{c('limit')}</th>
                  <th className="num">{c('insuredShort')}</th>
                  <th className="num">{c('liability')}</th>
                  <th className="num">{c('ceded')}</th>
                </tr>
              </thead>
              <tbody>
                {risks.map((r, i) => (
                  <tr key={i}>
                    <td>
                      <Truncate text={r.buyer} className="max-w-none text-slate-800" />
                      <span className="block truncate text-caption text-slate-500">
                        {r.policy_number}
                      </span>
                    </td>
                    <td className="num">{money(r.limit, r.currency_code)}</td>
                    <td className="num">{formatPercent(r.insured_percentage / 100, locale)}</td>
                    <td className="num">{money(r.liability, r.currency_code)}</td>
                    <td className="num">{money(r.ceded, r.currency_code)}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </section>
      )}
      <section>
        <SectionTitle
          className="mb-3"
          hint={c('lossesHint')}
          actions={
            losses.length > 0 && (
              <Button
                variant="secondary"
                onClick={() =>
                  void save(
                    'losses',
                    [
                      'claim',
                      'policy',
                      'buyer',
                      'lossDate',
                      'status',
                      'currency',
                      'paid',
                      'outstanding',
                      'recovered',
                      'incurred',
                      'share',
                    ].map(c),
                    losses.map((r) => [
                      r.claim_number,
                      r.policy_number,
                      r.buyer,
                      r.loss_date,
                      t(`claims.statuses.${r.status}`),
                      r.currency_code,
                      r.paid,
                      r.outstanding,
                      r.recovered,
                      r.incurred,
                      r.share,
                    ]),
                  )
                }
              >
                <Download />
                Excel
              </Button>
            )
          }
        >
          {c('losses')}
        </SectionTitle>
        {losses.length === 0 ? (
          <Card className="px-5 py-4 text-small text-slate-600">{c('noLosses')}</Card>
        ) : (
          <Table columns={[COL.fill, COL.date, COL.money, COL.money, COL.money]}>
            <thead>
              <tr>
                <th>{c('claim')}</th>
                <th>{c('lossDate')}</th>
                <th className="num">{c('paid')}</th>
                <th className="num">{c('outstanding')}</th>
                <th className="num">{c('share')}</th>
              </tr>
            </thead>
            <tbody>
              {losses.map((r) => (
                <tr key={r.claim_number}>
                  <td>
                    <span className="font-medium text-slate-800 tabular-nums">
                      {r.claim_number}
                    </span>
                    <span className="block truncate text-caption text-slate-500">{r.buyer}</span>
                  </td>
                  <td>{formatDate(r.loss_date, locale)}</td>
                  <td className="num">{money(r.paid, r.currency_code)}</td>
                  <td className="num">{money(r.outstanding, r.currency_code)}</td>
                  <td className="num">{money(r.share, r.currency_code)}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </section>
    </div>
  )
}
