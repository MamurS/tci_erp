/** «Мои полисы» — the cover the policyholder has, its terms in full, and the
 * endorsements to answer. Read-only otherwise: there is no write path for a
 * policy in the portal. The policies in force stand first. */

import { useTranslation } from 'react-i18next'

import {
  Badge,
  Callout,
  Card,
  DescriptionList,
  EmptyState,
  KeyFigures,
  PageHeader,
  SectionTitle,
  Spinner,
} from '../../components/ui'
import type { Fact } from '../../components/ui'
import { EM_DASH, formatAmount, formatDate, formatPercent, formatRate } from '../../lib/format'
import { useMyPolicies } from './api'
import type { DeclarationFrequency } from '../policies/types'
import type { ClientPolicy } from './types'
import { useMyPolicyParties } from '../parties/portal'
import { PortalEndorsements } from './PortalEndorsements'

const STATUS_TONE: Record<string, 'pos' | 'warn' | 'neg'> = {
  active: 'pos',
  suspended: 'warn',
  cancelled: 'neg',
  annulled: 'neg',
}

export function PortalPoliciesPage() {
  const { t } = useTranslation()
  const { data: policies, isLoading, isError } = useMyPolicies()
  if (isLoading) return <Spinner label={t('common.loading')} />
  const ordered = [...(policies ?? [])].sort((a, b) => Number(b.status === 'active') - Number(a.status === 'active'))
  return (
    <div>
      <PageHeader title={t('portal.policies.title')} subtitle={t('portal.policies.subtitle')} />
      {isError && <Callout tone="neg" title={t('portal.loadFailed')} className="mb-6" />}
      {ordered.length === 0 ? (
        !isError && <EmptyState title={t('portal.policies.empty')} hint={t('portal.policies.emptyHint')} />
      ) : (
        <div className="flex min-w-0 flex-col gap-10">
          {ordered.map((policy) => (
            <PolicyOverview key={policy.id} policy={policy} />
          ))}
        </div>
      )}
    </div>
  )
}

function PolicyOverview({ policy }: { policy: ClientPolicy }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.language
  const ccy = policy.currency_code
  const money = (v: number | null) => (v === null ? EM_DASH : `${formatAmount(v, locale)} ${ccy}`)
  const days = (v: number | null) =>
    v === null ? EM_DASH : t('portal.days', { count: v, value: v })

  const maxLiability =
    policy.max_liability_amount !== null
      ? money(policy.max_liability_amount)
      : policy.max_liability_premium_multiple !== null
        ? t('portal.policies.premiumMultiple', {
            value: formatAmount(policy.max_liability_premium_multiple, locale, 1),
          })
        : EM_DASH

  const { data: parties } = useMyPolicyParties()
  const own = (parties ?? []).filter((p) => p.policy_id === policy.id)
  const endorsements = { policyId: policy.id, frequency: policy.declaration_frequency as DeclarationFrequency | null }
  const term = (key: string, value: string): Fact => ({ label: t(`requests.terms.${key}`), value })

  const terms: Fact[] = [
    term(
      'product_structure',
      policy.product_structure ? t(`policies.structures.${policy.product_structure}`) : EM_DASH,
    ),
    term('currency_code', ccy),
    term('premium_rate_pct', formatRate(policy.premium_rate_pct, locale)),
    term('minimum_premium', money(policy.minimum_premium)),
    term('nql_amount', money(policy.nql_amount)),
    term('deductible_each_loss', money(policy.deductible_each_loss)),
    term('aggregate_first_loss', money(policy.aggregate_first_loss)),
    term('waiting_period_days', days(policy.waiting_period_days)),
    term('max_extension_period_days', days(policy.max_extension_period_days)),
    term('max_payment_terms_days', days(policy.max_payment_terms_days)),
    term(
      'declaration_frequency',
      policy.declaration_frequency
        ? t(`policies.frequencies.${policy.declaration_frequency}`)
        : EM_DASH,
    ),
  ]

  return (
    <section>
      <SectionTitle
        className="mb-3"
        actions={
          <Badge tone={STATUS_TONE[policy.status] ?? 'neutral'}>
            {t(`policies.statuses.${policy.status}`)}
          </Badge>
        }
      >
        {policy.policy_number}
      </SectionTitle>
      <KeyFigures
        className="mb-4"
        items={[
          {
            label: t('portal.policies.period'),
            // Each date stays whole; a narrow cell breaks after the dash.
            value: (
              <>
                <span className="whitespace-nowrap">
                  {formatDate(policy.inception_date, locale)} —
                </span>{' '}
                <span className="whitespace-nowrap">{formatDate(policy.expiry_date, locale)}</span>
              </>
            ),
            text: true,
          },
          {
            label: t('requests.terms.insured_percentage'),
            value:
              policy.insured_percentage === null
                ? EM_DASH
                : formatPercent(
                    policy.insured_percentage / 100,
                    locale,
                    Number.isInteger(Number(policy.insured_percentage)) ? 0 : 1,
                  ),
          },
          {
            label: t('requests.terms.discretionary_limit'),
            value: money(policy.discretionary_limit),
          },
          { label: t('requests.terms.max_liability_amount'), value: maxLiability },
        ]}
      />
      <PortalEndorsements {...endorsements} waiting className="mb-4" />
      <Card className="p-5">
        <SectionTitle className="mb-3">{t('portal.policies.terms')}</SectionTitle>
        {/* Two lists rather than columns={2}: each column then starts on the
            same line (the primitive trims only the first row of the whole
            list, so its second column sat lower). */}
        <div className="grid gap-x-10 md:grid-cols-2">
          <DescriptionList items={terms.slice(0, Math.ceil(terms.length / 2))} />
          <div className="border-t border-slate-100 pt-3 md:border-t-0 md:pt-0">
            <DescriptionList items={terms.slice(Math.ceil(terms.length / 2))} />
          </div>
        </div>
        {own.length > 0 && (
          <div className="mt-4 border-t border-slate-100 pt-4">
            <DescriptionList
              items={own.map((p) => ({
                label: t(p.kind === 'broker' ? 'parties.broker.title' : 'parties.portal.payee'),
                value:
                  p.kind === 'broker'
                    ? p.name
                    : `${p.name} · ${p.all_buyers ? t('parties.payee.all') : p.buyers.join(', ')}`,
              }))}
            />
          </div>
        )}
      </Card>
      <PortalEndorsements {...endorsements} waiting={false} className="mt-4" />
    </section>
  )
}
