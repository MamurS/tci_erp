/** Payments out and recoveries back, with the cumulative position between them.
 * The split is computed and frozen by tci.record_recovery; this only shows it. */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useAuth } from '../../auth/AuthContext'
import {
  Button,
  Card,
  COL,
  EmptyState,
  KeyFigures,
  Panel,
  Spinner,
  Table,
  Truncate,
} from '../../components/ui'
import { EM_DASH, formatAmount, formatDate } from '../../lib/format'
import { useCollections } from '../collection/api'
import { useClearance } from '../permits/api'
import { clearanceState } from '../permits/model'
import {
  useClaimPayments,
  useClaimPosition,
  useRecoveries,
} from './api'
import { PaymentModal, RecoveryModal } from './ClaimMoneyModals'
import type { Claim } from './types'

export function ClaimMoneyTab({ claim }: { claim: Claim }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.language
  const { roles } = useAuth()
  const { data: position, isLoading } = useClaimPosition(claim.id)
  const { data: payments } = useClaimPayments(claim.id)
  const { data: recoveries } = useRecoveries(claim.id)
  const { data: collections } = useCollections()
  // Asked only on the payer's screen; the case panel says why it is stopped.
  const { data: clearance } = useClearance({ claimId: claim.id }, roles.includes('claims'))
  const [paying, setPaying] = useState(false)
  const [recovering, setRecovering] = useState(false)

  const isClaims = roles.includes('claims')
  const canRecover = isClaims && (payments ?? []).length > 0

  if (isLoading) return <Spinner label={t('common.loading')} />
  // A payment is offered while something approved is still unpaid — the
  // database caps payments at the indemnity, so a fully paid claim has
  // nothing left to record.
  const canPay =
    isClaims &&
    ['approved', 'partially_approved', 'paid'].includes(claim.status) &&
    Number(position?.outstanding_indemnity ?? 0) > 0
  const state = clearance ? clearanceState(clearance) : null
  const mayPayNow = canPay && (state === 'clear' || state === 'allowed')
  const cur = claim.currency_code
  const decided = position?.approved_indemnity !== null && position?.approved_indemnity !== undefined
  // Until the claim is decided nothing is owed, paid or recovered: every
  // figure is "—", not a 0 that reads like a settled account.
  const figure = (value: number | null | undefined) =>
    !decided || value === null || value === undefined ? EM_DASH : `${formatAmount(Number(value), locale)} ${cur}`
  const noMovement = (payments ?? []).length === 0 && (recoveries ?? []).length === 0

  return (
    <div>
      <KeyFigures
        items={[
          { label: t('claims.money.approved'), value: figure(position?.approved_indemnity), tone: decided ? 'default' : 'muted' },
          { label: t('claims.money.paid'), value: figure(position?.paid_total), tone: decided ? 'default' : 'muted' },
          {
            label: t('claims.money.outstanding'),
            value: figure(position?.outstanding_indemnity),
            tone: !decided ? 'muted' : Number(position?.outstanding_indemnity ?? 0) > 0 ? 'warn' : 'default',
          },
          {
            label: t('claims.money.insurerNet'),
            value: figure(position?.insurer_net_position),
            meta: t('claims.money.insurerNetHint'),
            tone: decided ? 'default' : 'muted',
          },
        ]}
      />

      {noMovement && !canPay ? (
        <Card className="p-6">
          <EmptyState title={t('claims.money.emptyTitle')} hint={t('claims.money.emptyHint')} />
        </Card>
      ) : (
        <div className="space-y-5">
          <Panel
            title={t('claims.money.payments')}
            hint={t('claims.money.paymentsHint')}
            actions={
              mayPayNow && (
                <Button size="sm" variant="secondary" onClick={() => setPaying(true)}>
                  {t('claims.actions.recordPayment')}
                </Button>
              )
            }
          >
            {(payments ?? []).length === 0 ? (
              <p className="py-2 text-small text-slate-500">{t('claims.money.noPayments')}</p>
            ) : (
              <Table dense columns={[COL.date, COL.fill, COL.fill, COL.money]}>
                <thead>
                  <tr>
                    <th>{t('claims.fields.paidAt')}</th>
                    <th>{t('claims.payee.column')}</th>
                    <th>{t('claims.fields.reference')}</th>
                    <th className="num">{t('claims.fields.amount')}</th>
                  </tr>
                </thead>
                <tbody>
                  {(payments ?? []).map((p) => (
                    <tr key={p.id}>
                      <td className="whitespace-nowrap">{formatDate(p.paid_at, locale)}</td>
                      <td>
                        <Truncate text={p.payee?.name ?? t('claims.payee.holder')} className="max-w-none text-slate-800" />
                        {p.payee_reason && (
                          <span className="block text-caption whitespace-normal text-slate-500">{p.payee_reason}</span>
                        )}
                      </td>
                      <td className="text-slate-600">{p.reference ?? EM_DASH}</td>
                      <td className="num">
                        {formatAmount(Number(p.amount), locale)} {p.currency_code}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Panel>

          <Panel
            title={t('claims.money.recoveries')}
            hint={t('claims.money.splitRule')}
            actions={
              canRecover && (
                <Button size="sm" variant="secondary" onClick={() => setRecovering(true)}>
                  {t('claims.actions.recordRecovery')}
                </Button>
              )
            }
          >
            {(recoveries ?? []).length === 0 ? (
              <p className="py-2 text-small text-slate-500">{t('claims.money.noRecoveries')}</p>
            ) : (
              <Table dense columns={[COL.fill, COL.amount, COL.amount, COL.amount]}>
                <thead>
                  <tr>
                    <th>{t('claims.fields.receivedAt')}</th>
                    <th className="num">{t('claims.fields.net')}</th>
                    <th className="num">{t('claims.fields.insurerShare')}</th>
                    <th className="num">{t('claims.fields.policyholderShare')}</th>
                  </tr>
                </thead>
                <tbody>
                  {(recoveries ?? []).map((r) => (
                    <tr key={r.id}>
                      <td className="whitespace-nowrap">
                        {formatDate(r.received_at, locale)}
                        <span className="block text-caption text-slate-500">
                          {t('claims.money.grossLessCosts', {
                            gross: formatAmount(Number(r.gross_amount), locale),
                            costs: formatAmount(Number(r.recovery_costs), locale),
                          })}
                        </span>
                      </td>
                      <td className="num">{formatAmount(Number(r.net_amount), locale)}</td>
                      <td className="num">{formatAmount(Number(r.insurer_share), locale)}</td>
                      <td className="num">{formatAmount(Number(r.policyholder_share), locale)}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Panel>
        </div>
      )}

      {paying && <PaymentModal claim={claim} owed={Number(position?.outstanding_indemnity ?? 0)} fixed={clearance?.open?.amount ?? null} onClose={() => setPaying(false)} />}
      {recovering && <RecoveryModal
          claim={claim}
          paid={Number(position?.paid_total ?? 0)}
          claimable={Number(position?.claimable_amount ?? 0)}
          costsOpen={collections?.find((c) => c.claim_id === claim.id && !c.closed_at)?.costs_open}
          onClose={() => setRecovering(false)} />}
    </div>
  )
}
