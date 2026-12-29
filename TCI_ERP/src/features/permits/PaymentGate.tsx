/** What stands where the «pay» button would be: the button itself, or why the
 * money cannot go out yet and what to do about it. */

import { useState } from 'react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { Button, Callout } from '../../components/ui'
import { formatAmount } from '../../lib/format'
import { useClearance } from './api'
import type { PaymentTarget } from './api'
import { RequestPermitDialog } from './dialogs'
import { clearanceState } from './model'

export function PaymentGate({
  target,
  name,
  owed,
  currency,
  children,
}: {
  target: PaymentTarget
  name: string
  owed: number
  currency: string
  /** The way to pay; `fixed` is the one amount both directors allowed. */
  children: (fixed: number | null) => ReactNode
}) {
  const { t, i18n } = useTranslation()
  const { data, isError } = useClearance(target)
  const [asking, setAsking] = useState(false)
  if (isError) return <Callout tone="neg" title={t('common.loadFailed')} />
  if (!data) return null
  const state = clearanceState(data)
  if (state === 'clear') return children(null)
  const amount = data.open ? `${formatAmount(data.open.amount, i18n.language, 2)} ${data.open.currency_code}` : ''
  return (
    <div className="flex flex-col gap-3" data-payment-gate={state}>
      <Callout tone={state === 'allowed' ? 'info' : 'warn'} title={t(`permits.gate.${state}`, { amount })}>
        {t(`permits.gate.${state}Hint`)}{' '}
        {state === 'pending' ? (
          <Link className="text-accent-600 hover:underline" to={`/entities/${data.entity_id}?tab=sanctions`}>
            {t('permits.gate.openMatches')}
          </Link>
        ) : (
          data.open && (
            <Link className="text-accent-600 hover:underline" to={`/permits?item=${data.open.id}`}>
              {t('permits.gate.openPermit')}
            </Link>
          )
        )}
      </Callout>
      {state === 'needed' && <Button onClick={() => setAsking(true)}>{t('permits.ask.open')}</Button>}
      {state === 'allowed' && children(data.open!.amount)}
      {asking && (
        <RequestPermitDialog target={target} name={name} owed={owed} currency={currency} onClose={() => setAsking(false)} />
      )}
    </div>
  )
}
