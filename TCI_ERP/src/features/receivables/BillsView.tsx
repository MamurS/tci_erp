/** Every bill with money still open, the oldest first, and what to do with
 * it: invoice, record a payment, cancel one of a terminated policy. */

import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useAuth } from '../../auth/AuthContext'
import { usePageSearch } from '../../components/layout/usePageSearch'
import {
  ActionsMenu,
  Button,
  COL,
  Callout,
  Card,
  EmptyState,
  LinkRow,
  RowActions,
  SkeletonRows,
  Table,
  Truncate,
  ViewBar,
  actionsCol,
} from '../../components/ui'
import { formatAmount, formatDate } from '../../lib/format'
import { searchRows } from '../../lib/pageSearch'
import { InvoiceDialog, PaymentDialog } from '../policies/PremiumDialogs'
import { useBills } from './api'
import { CancelDialog } from './dialogs'
import { mayBill, mayCancelBill } from './model'
import type { Bill } from './model'

// The bill, when it is due, what is left of it — the state follows from the
// three (no number: not invoiced; red: late; «из …»: partly paid).
const READ = [COL.fill, COL.date, COL.money]
const WRITE = [...READ, actionsCol(['premiumAction'], 1)]

type Dialog = { kind: 'invoice' | 'payment' | 'cancel'; bill: Bill } | null

export function BillsView() {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const writer = mayBill(useAuth().roles)
  const { data, isLoading } = useBills()
  const { query } = usePageSearch('premium')
  const [dialog, setDialog] = useState<Dialog>(null)
  const [error, setError] = useState<string | null>(null)
  const rows = useMemo(
    () =>
      searchRows(data ?? [], query, (b: Bill) => [
        b.entity_name,
        b.policy_number,
        b.invoice_number,
        b.currency_code,
        t(`premium.instalmentStatuses.${b.derived_status}`),
      ]),
    [data, query, t],
  )
  const columns = writer ? WRITE : READ
  const searching = query.trim() !== ''
  const close = () => setDialog(null)
  const owed = (policyId: string) =>
    Math.round(
      (data ?? [])
        .filter((b) => b.policy_id === policyId)
        .reduce((sum, b) => sum + b.outstanding * 100, 0),
    ) / 100

  return (
    <div>
      <ViewBar hint={t('receivables.bills.hint')} />
      {error && <Callout tone="neg" className="mb-4" title={error} />}
      {!isLoading && !rows.length ? (
        <Card className="p-6">
          <EmptyState
            pictogram={searching ? 'search' : undefined}
            title={t(searching ? 'common.noMatches' : 'receivables.debtors.empty')}
            hint={t(searching ? 'common.noMatchesHint' : 'receivables.debtors.emptyHint')}
          />
        </Card>
      ) : (
        <Table id="premium-bills" columns={columns} stickyHead freezeFirst>
          <thead>
            <tr>
              <th>{t('policies.fields.policyholder')}</th>
              <th>{t('premium.fields.dueDate')}</th>
              <th className="num">{t('receivables.columns.outstanding')}</th>
              {writer && <th aria-label={t('common.actions')} />}
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <SkeletonRows columns={columns.length} />
            ) : (
              rows.map((b) => {
                const late = b.days_overdue > 0
                const menu = [
                  ...(b.invoice_number === null
                    ? [
                        {
                          key: 'payment',
                          label: t('premium.actions.recordPayment'),
                          onSelect: () => setDialog({ kind: 'payment', bill: b }),
                        },
                      ]
                    : []),
                  ...(mayCancelBill(b)
                    ? [
                        {
                          key: 'cancel',
                          label: t('receivables.cancelBill.submit'),
                          onSelect: () => setDialog({ kind: 'cancel', bill: b }),
                        },
                      ]
                    : []),
                ]
                return (
                  <LinkRow
                    key={b.instalment_id}
                    to={`/policies/${b.policy_id}?tab=premium&instalments=${b.instalment_id}`}
                    className="transition-colors hover:bg-slate-50"
                  >
                    <td>
                      <Truncate text={b.entity_name} className="max-w-none font-medium" />
                      <span className="block text-caption whitespace-normal text-slate-500">
                        {b.policy_number} ·{' '}
                        {b.invoice_number ?? t('receivables.notInvoiced')}
                      </span>
                      {b.origin === 'additional' && (
                        <span className="block text-caption whitespace-normal text-slate-500">
                          {t('receivables.additional.mark')}
                        </span>
                      )}
                    </td>
                    <td className={late ? 'font-medium text-neg-600' : ''}>
                      {formatDate(b.due_date, locale)}
                      {late && (
                        <span className="block text-caption">
                          {t('receivables.days', { count: b.days_overdue })}
                        </span>
                      )}
                    </td>
                    <td className={`num ${late ? 'font-semibold text-neg-600' : ''}`}>
                      {formatAmount(b.outstanding, locale)} {b.currency_code}
                      {b.outstanding < b.amount && (
                        <span className="block text-caption font-normal text-slate-500">
                          {t('receivables.ofAmount', { amount: formatAmount(b.amount, locale) })}
                        </span>
                      )}
                    </td>
                    {writer && (
                      <RowActions>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            setDialog({
                              kind: b.invoice_number === null ? 'invoice' : 'payment',
                              bill: b,
                            })
                          }
                        >
                          {t(
                            b.invoice_number === null
                              ? 'premium.actions.invoice'
                              : 'premium.actions.recordPayment',
                          )}
                        </Button>
                        <span className={menu.length ? '' : 'invisible'}>
                          <ActionsMenu
                            trigger="icon"
                            size="sm"
                            label={t('premium.actions.more', { sequence: b.sequence })}
                            disabled={!menu.length}
                            actions={menu}
                          />
                        </span>
                      </RowActions>
                    )}
                  </LinkRow>
                )
              })
            )}
          </tbody>
        </Table>
      )}
      {dialog?.kind === 'invoice' && (
        <InvoiceDialog
          policyId={dialog.bill.policy_id}
          policyNumber={dialog.bill.policy_number}
          currency={dialog.bill.currency_code}
          instalment={{ ...dialog.bill, id: dialog.bill.instalment_id }}
          onClose={close}
          onError={setError}
        />
      )}
      {dialog?.kind === 'payment' && (
        <PaymentDialog
          policyId={dialog.bill.policy_id}
          currency={dialog.bill.currency_code}
          outstanding={owed(dialog.bill.policy_id)}
          suggested={dialog.bill.outstanding}
          onClose={close}
          onError={setError}
        />
      )}
      {dialog?.kind === 'cancel' && (
        <CancelDialog
          kind="cancelBill"
          id={dialog.bill.instalment_id}
          name={`${dialog.bill.invoice_number ?? dialog.bill.policy_number} · ${formatAmount(dialog.bill.amount, locale, 2)} ${dialog.bill.currency_code}`}
          onClose={close}
        />
      )}
    </div>
  )
}
