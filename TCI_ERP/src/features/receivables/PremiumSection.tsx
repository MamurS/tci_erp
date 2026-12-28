/**
 * «Расчёты по премии» (0124): who owes what and for how long, what is still
 * to be billed, statements agreed with the policyholders, and the bank
 * statements the payments come from.
 */

import { AlarmClock, FilePlus2, Hourglass, WalletCards } from 'lucide-react'
import { Suspense, lazy, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'

import { useAuth } from '../../auth/AuthContext'
import { KpiCard, SectionPage, Spinner } from '../../components/ui'
import { formatAmount, formatCompact } from '../../lib/format'
import { AccountingView } from './AccountingView'
import { AdditionalView } from './AdditionalView'
import { useAdditionalPremium, useBills } from './api'
import { BillsView } from './BillsView'
import { DebtorsView } from './DebtorsView'
import { agesInUzs, parseReceivableView, receivableViewsFor, sumUzs } from './model'
import { StatementsView } from './StatementsView'
import { BrokersView } from '../parties/BrokersView'

const PaymentsView = lazy(() =>
  import('../policies/payments/PaymentsView').then((m) => ({ default: m.PaymentsView })),
)

export function PremiumSection() {
  const { t } = useTranslation()
  const { roles } = useAuth()
  const [params, setParams] = useSearchParams()
  const view = parseReceivableView(params.get('view'), roles)
  return (
    <SectionPage
      title={t('nav.premium')}
      tabs={receivableViewsFor(roles).map((key) => ({
        key,
        label: t(`receivables.views.${key}`),
      }))}
      active={view}
      onChange={(key) => setParams({ view: key }, { replace: true })}
      figures={<Figures />}
    >
      {view === 'debtors' ? (
        <DebtorsView />
      ) : view === 'bills' ? (
        <BillsView />
      ) : view === 'additional' ? (
        <AdditionalView />
      ) : view === 'statements' ? (
        <StatementsView />
      ) : view === 'brokers' ? (
        <BrokersView />
      ) : view === 'accounting' ? (
        <AccountingView />
      ) : (
        <Suspense fallback={<Spinner />}>
          <PaymentsView />
        </Suspense>
      )}
    </SectionPage>
  )
}

function Figures() {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const { data: bills } = useBills()
  const { data: additional } = useAdditionalPremium()
  const book = useMemo(() => agesInUzs(bills ?? []), [bills])
  const unbilled = useMemo(() => sumUzs(additional ?? [], (r) => r.unbilled), [additional])
  const uzs = (value: number, ready: boolean, missing: number) => ({
    value: ready ? formatCompact(value, locale) : undefined,
    unit: 'UZS',
    title: `${formatAmount(value, locale)} UZS`,
    meta: missing > 0 ? t('receivables.missingRates', { count: missing }) : undefined,
  })
  return (
    <>
      <KpiCard
        tone="inverse"
        icon={<WalletCards />}
        label={t('receivables.figures.owed')}
        {...uzs(book.total, !!bills, book.missingRates)}
        to="/premium?view=debtors"
      />
      <KpiCard
        tone="inverse"
        icon={<AlarmClock />}
        label={t('receivables.figures.overdue')}
        {...uzs(book.overdue, !!bills, 0)}
        to="/premium?view=bills"
      />
      <KpiCard
        tone="inverse"
        icon={<Hourglass />}
        label={t('receivables.figures.older')}
        {...uzs(book.ages.older, !!bills, 0)}
        to="/premium?view=bills"
      />
      <KpiCard
        tone="inverse"
        icon={<FilePlus2 />}
        label={t('receivables.figures.unbilled')}
        {...uzs(unbilled.total, !!additional, unbilled.missingRates)}
        to="/premium?view=additional"
      />
    </>
  )
}
