/** The policy today, beside its terms: how much of the period is left, the
 * premium of the year and what has been paid, what claims took of it. */

import { useTranslation } from 'react-i18next'

import { DescriptionList, Meter, SectionTitle } from '../../components/ui'
import { EM_DASH, formatAmount, formatDate, formatPercent } from '../../lib/format'
import { usePolicyPortfolio } from '../portfolio/api'
import { daysToExpiry } from './renewal/model'
import type { PolicyWithRefs } from './types'

export function PolicyNow({ policy, today }: { policy: PolicyWithRefs; today: string }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.language
  const { data } = usePolicyPortfolio()
  const row = data?.find((r) => r.policy_id === policy.id)
  const money = (v: number | string | null | undefined) =>
    v === null || v === undefined ? EM_DASH : `${formatAmount(Number(v), locale)}\u00a0${policy.currency_code}`

  const length = daysToExpiry(policy.expiry_date, policy.inception_date) + 1
  const passed = Math.min(Math.max(length - daysToExpiry(policy.expiry_date, today) - 1, 0), length)
  const left = daysToExpiry(policy.expiry_date, today)
  const base = Number(row?.premium_base ?? 0)
  const paid = Number(row?.premium_paid ?? 0)
  const overdue = Number(row?.premium_overdue ?? 0)

  return (
    <section data-policy-now>
      <SectionTitle className="mb-4">{t('policies.now.title')}</SectionTitle>
      <div className="flex flex-col gap-4">
        <Meter
          label={t('policies.now.period')}
          value={passed}
          cap={length}
          tone="ok"
          figure={left >= 0 ? t('policies.now.daysLeft', { count: left }) : t('policies.now.ended')}
          note={t('policies.now.until', { date: formatDate(policy.expiry_date, locale) })}
        />
        {row && base > 0 && (
          <Meter
            label={t('policies.now.premiumPaid')}
            value={paid}
            cap={base}
            tone={overdue > 0 ? 'over' : 'ok'}
            figure={t('policies.now.paidOf', { paid: formatAmount(paid, locale), base: money(base) })}
            note={overdue > 0 ? t('policies.now.overdue', { amount: money(overdue) }) : undefined}
          />
        )}
      </div>
      <div className="mt-4 border-t border-slate-100 pt-4">
        <DescriptionList
          items={[
            { label: t('policies.renewal.limits'), value: row ? formatAmount(Number(row.limits_count), locale) : EM_DASH },
            { label: t('policies.renewal.incurred'), value: money(row?.incurred) },
            {
              label: t('policies.renewal.lossRatio'),
              value: row?.loss_ratio_pct == null ? EM_DASH : formatPercent(Number(row.loss_ratio_pct) / 100, locale),
            },
          ]}
        />
      </div>
    </section>
  )
}
