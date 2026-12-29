/**
 * «Просроченная задолженность» — the policyholder reports a buyer who has
 * stopped paying, and sees what that did.
 *
 * Two things this screen must be blunt about:
 *
 *  - the DEADLINE. A late notification can prejudice cover, so the date is
 *    computed and shown before they file, not after.
 *  - the SUSPENSION. Filing suspends the buyer's limit immediately. Hiding
 *    that would let them keep shipping on cover that no longer exists.
 */

import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  AmountInput,
  Badge,
  Button,
  Callout,
  Card,
  COL,
  DateInput,
  EmptyState,
  Field,
  labelCol,
  PageHeader,
  parseAmount,
  SectionTitle,
  Spinner,
  Table,
  Truncate,
} from '../../components/ui'
import { usePageSearch } from '../../components/layout/usePageSearch'
import { formatAmount, formatDate, formatMoment } from '../../lib/format'
import { searchRows } from '../../lib/pageSearch'
import { MyCollections } from '../collection/portal'
import { isReportedLate, noaDeadline } from '../overdue/noa'
import {
  useClientFileNoa,
  useClientOverdues,
} from './api'
import { BuyerPicker } from './BuyerPicker'
import type { PickedBuyer } from './BuyerPicker'
import { PolicyChoice, useActivePolicy } from './PolicyChoice'
import { PortalNoMatches, PortalSearch } from './PortalSearch'
import { refusalKey } from '../../lib/refusals'

export function PortalOverduesPage() {
  const { t, i18n } = useTranslation()
  const locale = i18n.language
  const { data: overdues, isLoading } = useClientOverdues()
  const file = useClientFileNoa()

  const { policies, policy: activePolicy, choose } = useActivePolicy()

  // The page search over the reported accounts (PortalSearch).
  const { query, setQuery } = usePageSearch('portal-overdues')
  const shown = searchRows(overdues ?? [], query, (n) => [
    n.buyer_name,
    n.overdue_amount,
    formatAmount(Number(n.overdue_amount), locale),
    n.currency_code,
    t(`overdues.statuses.${n.status}`),
    n.limit_suspended ? t('portal.overdues.suspended') : null,
  ])
  const [buyer, setBuyer] = useState<PickedBuyer | null>(null)
  const [firstDue, setFirstDue] = useState('')
  const [amount, setAmount] = useState('')
  const [error, setError] = useState<string | null>(null)

  const today = new Date().toISOString().slice(0, 10)
  const ready = Boolean(buyer && firstDue && (parseAmount(amount) ?? 0) > 0)

  // The deadline and the verdict, computed here so the warning appears while
  // they fill the form in. Mirrors tci.noa_deadline.
  const lateness = useMemo(() => {
    if (!firstDue || !activePolicy) return null
    const deadline = noaDeadline(
      firstDue,
      activePolicy.max_extension_period_days ?? 0,
      activePolicy.noa_window_days ?? 30,
    )
    return {
      deadline,
      late: isReportedLate(
        firstDue,
        activePolicy.max_extension_period_days ?? 0,
        activePolicy.noa_window_days ?? 30,
        today,
      ),
    }
  }, [firstDue, activePolicy, today])

  return (
    <div className="space-y-6">
      <PageHeader title={t('portal.overdues.title')} subtitle={t('portal.overdues.subtitle')} />

      {/* The page's one search, in the same place as on every portal list. */}
      <PortalSearch query={query} onChange={setQuery} placeholder={t('portal.search.overdues')} />

      {error && <Callout tone="neg" title={error} />}

      {activePolicy && (
        <Card className="p-5">
          <SectionTitle className="mb-4" hint={t('portal.overdues.fileHint')}>
            {t('portal.overdues.fileTitle')}
          </SectionTitle>

          {policies.length > 1 && (
            <div className="mb-4 max-w-md">
              <Field label={t('portal.limits.policy')}>
                <PolicyChoice
                  policies={policies}
                  value={activePolicy.id}
                  onChange={(id) => {
                    choose(id)
                    setBuyer(null)
                  }}
                />
              </Field>
            </div>
          )}
          <div className="grid items-end gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
            {/* Any buyer: one sold to under the discretionary limit is
                reported too, and late notice costs the cover all the same. */}
            <Field label={t('limits.fields.buyer')}>
              <BuyerPicker policyId={activePolicy.id} value={buyer} onChange={setBuyer} />
            </Field>
            <Field label={t('overdues.fields.firstDueDate')}>
              <DateInput value={firstDue} max={today} onChange={setFirstDue} />
            </Field>
            <Field label={t('overdues.fields.overdueAmount')}>
              <AmountInput value={amount} onChange={setAmount} suffix={activePolicy.currency_code} />
            </Field>
            <Button
              disabled={!ready}
              loading={file.isPending}
              title={ready ? undefined : t('portal.overdues.fillToFile')}
              onClick={() => {
                if (!buyer) return
                setError(null)
                void file
                  .mutateAsync({
                    policy_id: activePolicy.id,
                    entity_id: buyer.id,
                    first_due_date: firstDue,
                    overdue_amount: parseAmount(amount) ?? 0,
                  })
                  .then(() => {
                    setBuyer(null)
                    setFirstDue('')
                    setAmount('')
                  })
                  .catch((e: unknown) => setError(t(refusalKey(e))))
              }}
            >
              {t('portal.overdues.actions.file')}
            </Button>
          </div>

          {/* What filing WILL do, said once the person is actually filing
              against a buyer — not as a standing alarm on an empty form. */}
          {(lateness || buyer?.hasLimit) && (
            <div className="mt-4 flex flex-col gap-3">
              {lateness && (
                <Callout
                  tone={lateness.late ? 'neg' : 'info'}
                  title={
                    lateness.late
                      ? t('portal.overdues.lateWarning', { date: formatDate(lateness.deadline, locale) })
                      : t('portal.overdues.deadlineHint', { date: formatDate(lateness.deadline, locale) })
                  }
                />
              )}
              {buyer?.hasLimit && (
                <Callout tone="warn" title={t('portal.overdues.suspensionTitle')}>
                  {t('portal.overdues.suspensionWarning')}
                </Callout>
              )}
            </div>
          )}
        </Card>
      )}

      <Card className="p-5">
        <SectionTitle className="mb-3">{t('portal.overdues.listTitle')}</SectionTitle>
        {isLoading ? (
          <Spinner label={t('common.loading')} />
        ) : !overdues?.length ? (
          <EmptyState title={t('portal.overdues.empty')} hint={t('portal.overdues.emptyHint')} />
        ) : !shown.length ? (
          <PortalNoMatches onClear={() => setQuery('')} />
        ) : (
          <Table
            yields={[3, 2]}
            columns={[COL.fill, '10.75rem', '6.75rem', COL.moment, labelCol('portalCover'), labelCol('overdueStatus')]}
            fillMin="9rem"
          >
            <thead>
              <tr>
                <th>{t('limits.fields.buyer')}</th>
                <th className="num">{t('overdues.fields.overdueAmount')}</th>
                <th className="num">{t('overdues.fields.daysPastDue')}</th>
                <th>{t('overdues.fields.reported')}</th>
                <th>{t('portal.overdues.cover')}</th>
                <th>{t('overdues.fields.status')}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((n) => (
                <tr key={n.id}>
                  <td className="font-medium">
                    <Truncate text={n.buyer_name} className="max-w-none" />
                  </td>
                  <td className="num">
                    {formatAmount(Number(n.overdue_amount), locale)} {n.currency_code}
                  </td>
                  <td className="num">{n.days_past_due}</td>
                  <td className="whitespace-nowrap text-small">
                    {n.reported_late ? (
                      <Badge tone="negStrong">{t('overdues.lateBy', { days: n.days_late })}</Badge>
                    ) : (
                      <span className="text-slate-500">
                        {formatMoment(n.reported_at, locale)}
                      </span>
                    )}
                  </td>
                  <td>
                    {n.limit_suspended ? (
                      <Badge tone="warn">{t('portal.overdues.suspended')}</Badge>
                    ) : (
                      <span className="text-small text-slate-500">
                        {t('portal.overdues.noLimitAffected')}
                      </span>
                    )}
                  </td>
                  <td>
                    <Badge tone={n.status === 'open' ? 'warn' : 'neutral'}>
                      {t(`overdues.statuses.${n.status}`)}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <MyCollections />
    </div>
  )
}
