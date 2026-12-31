/**
 * Renewal on the policy page: what this policy continues or is continued by,
 * the experience a renewal is priced on while the end is near, and the two
 * decisions — prepare the renewal, or do not renew, with the reason.
 */

import { Ban, CalendarSync } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import { Button, Callout, Card, DateInput, Field, Input, KeyFigures, Modal, SectionTitle, Textarea } from '../../../components/ui'
import { EM_DASH, formatAmount, formatDate, formatPercent } from '../../../lib/format'
import { refusalOr } from '../../../lib/optimistic'
import { usePolicyPortfolio } from '../../portfolio/api'
import { usePolicies } from '../api'
import type { PolicyWithRefs } from '../types'
import { useDeclineRenewal, useRenewPolicy } from './api'
import { RENEWAL_NOTICE_DAYS, daysToExpiry, mayRenew, renewalDates, renewalNumber } from './model'

export function RenewalPanel({ policy, today, mayWrite }: { policy: PolicyWithRefs; today: string; mayWrite: boolean }) {
  const { t, i18n } = useTranslation()
  const { data: policies } = usePolicies()
  const [open, setOpen] = useState<'renew' | 'decline' | null>(null)
  if (!policies) return null
  const previous = policies.find((p) => p.id === policy.renewed_from_id)
  const next = policies.find((p) => p.renewed_from_id === policy.id && p.status !== 'annulled')
  const days = daysToExpiry(policy.expiry_date, today)
  const due = !next && !policy.renewal_declined_at && mayRenew(policy.status) && days <= RENEWAL_NOTICE_DAYS
  if (!previous && !next && !policy.renewal_declined_at && !due) return null
  const link = (p: PolicyWithRefs) => (
    <Link to={`/policies/${p.id}`} className="text-accent-700 hover:underline">
      {p.policy_number}
    </Link>
  )

  return (
    <div className="mb-5 flex flex-col gap-3" data-renewal>
      {(previous || next) && (
        <p className="text-small text-slate-600">
          {previous && (
            <>
              {t('policies.renewal.continues')} {link(previous)}
            </>
          )}
          {previous && next && ' · '}
          {next && (
            <>
              {t(next.status === 'draft' ? 'policies.renewal.preparedAs' : 'policies.renewal.continuedBy')} {link(next)}
            </>
          )}
        </p>
      )}
      {policy.renewal_declined_at && !next && (
        <Callout
          tone="info"
          title={t('policies.renewal.declined', { date: formatDate(policy.renewal_declined_at, i18n.language) })}
          action={
            mayWrite && mayRenew(policy.status) ? (
              <Button size="sm" variant="secondary" onClick={() => setOpen('renew')}>
                {t('policies.renewal.renewAnyway')}
              </Button>
            ) : undefined
          }
        >
          {policy.renewal_decline_reason}
        </Callout>
      )}
      {due && (
        <Card className="p-5" id="renewal">
          <SectionTitle
            className="mb-3"
            actions={
              mayWrite ? (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => setOpen('renew')}>
                    {t('policies.renewal.renew')}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setOpen('decline')}>
                    {t('policies.renewal.decline')}
                  </Button>
                </div>
              ) : undefined
            }
          >
            {days >= 0
              ? t('policies.renewal.dueIn', { count: days, date: formatDate(policy.expiry_date, i18n.language) })
              : t('policies.renewal.ended', { date: formatDate(policy.expiry_date, i18n.language) })}
          </SectionTitle>
          <Experience policyId={policy.id} currency={policy.currency_code} />
        </Card>
      )}
      {open === 'renew' && <RenewModal policy={policy} taken={policies.map((p) => p.policy_number)} onClose={() => setOpen(null)} />}
      {open === 'decline' && <DeclineModal policy={policy} onClose={() => setOpen(null)} />}
    </div>
  )
}

/** What the year brought: the figures a renewal is priced on (0052's own). */
export function Experience({ policyId, currency }: { policyId: string; currency: string }) {
  const { t, i18n } = useTranslation()
  const { data } = usePolicyPortfolio()
  const row = data?.find((r) => r.policy_id === policyId)
  const money = (v: number | string | null | undefined) =>
    v === null || v === undefined ? EM_DASH : `${formatAmount(Number(v), i18n.language)} ${currency}`
  return (
    <KeyFigures
      className="mb-0"
      items={[
        { label: t('policies.renewal.premiumBase'), value: money(row?.premium_base) },
        { label: t('policies.renewal.incurred'), value: money(row?.incurred) },
        {
          label: t('policies.renewal.lossRatio'),
          value: row?.loss_ratio_pct == null ? EM_DASH : formatPercent(Number(row.loss_ratio_pct) / 100, i18n.language),
        },
        { label: t('policies.renewal.limits'), value: row ? formatAmount(Number(row.limits_count), i18n.language) : EM_DASH },
      ]}
    />
  )
}

function RenewModal({ policy, taken, onClose }: { policy: PolicyWithRefs; taken: readonly string[]; onClose: () => void }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const renew = useRenewPolicy(policy.id)
  const dates = renewalDates(policy)
  const [number, setNumber] = useState(() => renewalNumber(policy.policy_number, taken))
  const [inception, setInception] = useState(dates.inception)
  const [expiry, setExpiry] = useState(dates.expiry)
  const [error, setError] = useState<string | null>(null)
  const submit = async () => {
    setError(null)
    try {
      const id = await renew.mutateAsync({ number: number.trim(), inception, expiry })
      void navigate(`/policies/${id}/edit`)
    } catch (failure) {
      setError(refusalOr(failure, 'common.saveFailed'))
    }
  }
  return (
    <Modal beside size="form"
      icon={<CalendarSync />}
      open
      onClose={onClose}
      description={policy.legal_entities?.name}
      title={t('policies.renewal.title', { number: policy.policy_number })}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button onClick={() => void submit()} loading={renew.isPending} disabled={!number.trim() || !inception || !expiry}>
            {t('policies.renewal.prepare')}
          </Button>
        </>
      }
    >
      <div className="rounded-xl bg-slate-50 p-4">
        <h3 className="mb-3 text-small font-semibold text-slate-800">{t('policies.studio.previousYear')}</h3>
        <Experience policyId={policy.id} currency={policy.currency_code} />
      </div>
      <div className="form-row">
        <Field label={t('policies.fields.policyNumber')}>
          <Input value={number} onChange={(e) => setNumber(e.target.value)} />
        </Field>
        <Field label={t('policies.fields.inceptionDate')}>
          <DateInput value={inception} min={dates.inception} onChange={setInception} />
        </Field>
        <Field label={t('policies.fields.expiryDate')}>
          <DateInput value={expiry} min={inception} onChange={setExpiry} />
        </Field>
      </div>
      {inception > dates.inception && <Callout tone="warn" title={t('policies.renewal.gap')} />}
      <div>
        <h3 className="mb-2 text-small font-semibold text-slate-800">{t('policies.renewal.next')}</h3>
        <ol className="flex list-decimal flex-col gap-1 pl-5 text-small text-slate-600">
          {(['draft', 'terms', 'limits'] as const).map((step) => (
            <li key={step}>{t(`policies.renewal.steps.${step}`)}</li>
          ))}
        </ol>
      </div>
      {error && (
        <p className="text-small text-neg-500" role="alert">
          {t(error)}
        </p>
      )}
    </Modal>
  )
}

function DeclineModal({ policy, onClose }: { policy: PolicyWithRefs; onClose: () => void }) {
  const { t } = useTranslation()
  const decline = useDeclineRenewal(policy.id)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const submit = async () => {
    setError(null)
    try {
      await decline.mutateAsync(reason)
      onClose()
    } catch (failure) {
      setError(refusalOr(failure, 'common.saveFailed'))
    }
  }
  return (
    <Modal
      beside
      icon={<Ban />}
      tone="danger"
      open
      onClose={onClose}
      title={t('policies.renewal.declineTitle', { number: policy.policy_number })}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button onClick={() => void submit()} loading={decline.isPending} disabled={!reason.trim()}>
            {t('policies.renewal.decline')}
          </Button>
        </>
      }
    >
      <p className="text-small text-slate-600">{t('policies.renewal.declineHint')}</p>
      <Field label={t('policies.renewal.declineReason')}>
        <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} />
      </Field>
      {error && (
        <p className="text-small text-neg-500" role="alert">
          {t(error)}
        </p>
      )}
    </Modal>
  )
}
