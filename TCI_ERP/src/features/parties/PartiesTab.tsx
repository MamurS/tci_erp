/** «Участники» of a policy (0138): who a claim is paid to instead of the
 * policyholder, and the broker with what it has earned here. */

import { Handshake, Landmark } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { useAuth } from '../../auth/AuthContext'
import { Badge, Button, Callout, Card, DescriptionList, SectionTitle, Spinner } from '../../components/ui'
import { todayIso } from '../../components/ui/dateEntry'
import { EM_DASH, formatAmount, formatDate, formatPercent } from '../../lib/format'
import { useBrokers, useCommissions, usePayees } from './api'
import { AddPayeeDialog, BrokerDialog, EndPayeeDialog } from './dialogs'
import { byState, holdState, mayNameParties, openBroker, pctDigits } from './model'
import type { Payee } from './model'

type Open = 'payee' | 'broker' | 'removeBroker' | Payee | null

const pct = (v: number, locale: string) => formatPercent(v / 100, locale, pctDigits(v))

export function PartiesTab({
  policy,
}: {
  policy: { id: string; policy_number: string; entity_id: string; inception_date: string; currency_code: string; status: string }
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const { roles } = useAuth()
  const payees = usePayees({ policyId: policy.id })
  const brokers = useBrokers({ policyId: policy.id })
  const commissions = useCommissions({ policyId: policy.id })
  const [open, setOpen] = useState<Open>(null)
  const today = todayIso()

  if (payees.isLoading || brokers.isLoading) return <Spinner label={t('common.loading')} />
  if (payees.isError || brokers.isError) return <Callout tone="neg" title={t('common.loadFailed')} />

  const writer = mayNameParties(roles) && policy.status !== 'annulled'
  const banks = byState(payees.data ?? [], today)
  const all = brokers.data ?? []
  const current = openBroker(all)
  // A broker ended ahead still earns until its last day.
  const leaving = byState(all, today).current.filter((b) => b.id !== current?.id)
  const former = byState(all, today).ended.filter((b) => b.replaced_at === null)
  const earned = (commissions.data ?? []).filter((c) => c.broker_id === current?.entity_id)
  const money = (v: number) => `${formatAmount(v, locale, 2)} ${policy.currency_code}`

  return (
    <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0" data-parties>
      <Card className="p-5">
        <SectionTitle
          className="mb-1 min-h-9"
          actions={
            writer && banks.current.length > 0 && (
              <Button size="sm" variant="secondary" onClick={() => setOpen('payee')}>
                {t('parties.payee.addMore')}
              </Button>
            )
          }
        >
          {t('parties.payee.title')}
        </SectionTitle>
        <p className="mb-4 text-small text-slate-600">{t('parties.payee.explain')}</p>
        {banks.current.length === 0 ? (
          <Nobody
            icon={<Landmark />}
            text={t('parties.payee.none')}
            action={writer ? t('parties.payee.add') : null}
            onAction={() => setOpen('payee')}
          />
        ) : (
          <ul className="flex flex-col gap-4">
            {banks.current.map((p) => (
              <li key={p.id} className="rounded-xl bg-slate-50 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <Link to={`/entities/${p.entity_id}`} className="min-w-0 text-lead font-semibold wrap-anywhere text-accent-700 hover:underline">
                    {p.name}
                  </Link>
                  <Badge tone={holdState(p, today) === 'live' ? 'pos' : 'neutral'}>{t(`parties.states.${holdState(p, today)}`)}</Badge>
                </div>
                <div className="mt-2">
                  <DescriptionList
                    items={[
                      {
                        label: t('parties.payee.scope'),
                        value: p.all_buyers ? t('parties.payee.all') : p.buyers.map((b) => b.name).join(', '),
                      },
                      {
                        label: t('parties.payee.reference'),
                        value: [p.reference, p.signed_on && formatDate(p.signed_on, locale)].filter(Boolean).join(' · '),
                      },
                      {
                        label: t('parties.holds'),
                        value: p.ended_on
                          ? `${formatDate(p.valid_from, locale)} — ${formatDate(p.ended_on, locale)}`
                          : t('parties.since', { date: formatDate(p.valid_from, locale) }),
                      },
                      ...(p.note ? [{ label: t('parties.note'), value: p.note }] : []),
                    ]}
                  />
                </div>
                {writer && p.ended_on === null && (
                  <Button size="sm" variant="secondary" className="mt-3" onClick={() => setOpen(p)}>
                    {t('parties.payee.end')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        <Former
          rows={banks.ended.map((p) => ({
            id: p.id,
            text: `${p.name}, ${formatDate(p.valid_from, locale)} — ${p.ended_on ? formatDate(p.ended_on, locale) : EM_DASH}`,
            note: p.end_reason,
          }))}
        />
      </Card>

      <Card className="p-5">
        <SectionTitle className="mb-1 min-h-9">{t('parties.broker.title')}</SectionTitle>
        <p className="mb-4 text-small text-slate-600">{t('parties.broker.explain')}</p>
        {!current ? (
          <Nobody
            icon={<Handshake />}
            text={t('parties.broker.none')}
            action={writer ? t('parties.broker.add') : null}
            onAction={() => setOpen('broker')}
          />
        ) : (
          <div className="rounded-xl bg-slate-50 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <Link to={`/entities/${current.entity_id}`} className="min-w-0 text-lead font-semibold wrap-anywhere text-accent-700 hover:underline">
                {current.name}
              </Link>
              <Badge tone={holdState(current, today) === 'live' ? 'pos' : 'neutral'}>
                {t(`parties.states.${holdState(current, today)}`)}
              </Badge>
            </div>
            <div className="mt-2">
              <DescriptionList
                items={[
                  { label: t('parties.broker.commission'), value: pct(current.commission_pct, locale) },
                  { label: t('parties.broker.premium'), value: money(earned.reduce((s, c) => s + c.premium, 0)) },
                  { label: t('parties.broker.earned'), value: money(earned.reduce((s, c) => s + c.commission, 0)) },
                  { label: t('parties.broker.agreement'), value: current.agreement ?? EM_DASH },
                  {
                    label: t('parties.holds'),
                    value: current.valid_from
                      ? t('parties.since', { date: formatDate(current.valid_from, locale) })
                      : t('parties.fromStart'),
                  },
                ]}
              />
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {writer && (
                <>
                  <Button size="sm" variant="secondary" onClick={() => setOpen('broker')}>
                    {t('parties.broker.change')}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setOpen('removeBroker')}>
                    {t('parties.broker.remove')}
                  </Button>
                </>
              )}
            </div>
          </div>
        )}
        <Former
          rows={[...leaving, ...former].map((b) => ({
            id: b.id,
            text: `${b.name}, ${pct(b.commission_pct, locale)}, ${t('parties.until', { date: b.ended_on ? formatDate(b.ended_on, locale) : EM_DASH })}`,
            note: b.end_reason,
          }))}
        />
      </Card>

      {open === 'payee' && <AddPayeeDialog policy={policy} onClose={() => setOpen(null)} />}
      {(open === 'broker' || open === 'removeBroker') && (
        <BrokerDialog
          target={{ policyId: policy.id }}
          current={current}
          remove={open === 'removeBroker'}
          premiumReceived={earned.length > 0}
          onClose={() => setOpen(null)}
        />
      )}
      {open !== null && typeof open === 'object' && <EndPayeeDialog payee={open} onClose={() => setOpen(null)} />}
    </div>
  )
}

function Nobody({
  icon,
  text,
  action,
  onAction,
}: {
  icon: React.ReactNode
  text: string
  action: string | null
  onAction: () => void
}) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-xl bg-slate-50 p-4">
      <p className="flex items-start gap-3 text-small text-slate-700 [&_svg]:size-5 [&_svg]:shrink-0 [&_svg]:text-slate-500">
        {icon}
        {text}
      </p>
      {action && <Button size="sm" onClick={onAction}>{action}</Button>}
    </div>
  )
}

function Former({ rows }: { rows: { id: string; text: string; note: string | null }[] }) {
  const { t } = useTranslation()
  if (!rows.length) return null
  return (
    <div className="mt-4 border-t border-slate-100 pt-3">
      <p className="text-small font-medium text-slate-700">{t('parties.former')}</p>
      <ul className="mt-1 flex flex-col gap-1 text-small text-slate-600">
        {rows.map((r) => (
          <li key={r.id}>
            {r.text}
            {r.note && <span className="block text-caption text-slate-500">{r.note}</span>}
          </li>
        ))}
      </ul>
    </div>
  )
}
