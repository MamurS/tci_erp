/** The broker of a submission, named before there is a policy. It moves to the
 * policy when the policy is issued. */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useAuth } from '../../auth/AuthContext'
import { Button } from '../../components/ui'
import { formatPercent } from '../../lib/format'
import { useBrokers } from './api'
import { BrokerDialog } from './dialogs'
import { mayNameBroker, openBroker, pctDigits } from './model'

export function RequestBroker({ requestId, open: live }: { requestId: string; open: boolean }) {
  const { t, i18n } = useTranslation()
  const { roles } = useAuth()
  const { data } = useBrokers({ requestId })
  const [dialog, setDialog] = useState<'set' | 'remove' | null>(null)
  if (!data) return null
  const broker = openBroker(data)
  const writer = live && mayNameBroker(roles, 'request')
  if (!broker && !writer) return null
  return (
    <div className="mt-4 border-t border-slate-100 pt-4 text-small" data-request-broker>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="text-slate-500">{t('parties.broker.title')}</span>
        {broker && (
          <span className="ml-auto text-end font-medium wrap-anywhere text-slate-800">
            {broker.name} · {formatPercent(broker.commission_pct / 100, i18n.language, pctDigits(broker.commission_pct))}
          </span>
        )}
      </div>
      {writer && (
        <div className="mt-2 flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => setDialog('set')}>
            {t(broker ? 'parties.broker.change' : 'parties.broker.add')}
          </Button>
          {broker && (
            <Button size="sm" variant="ghost" onClick={() => setDialog('remove')}>
              {t('parties.broker.remove')}
            </Button>
          )}
        </div>
      )}
      {dialog && (
        <BrokerDialog target={{ requestId }} current={broker} remove={dialog === 'remove'} onClose={() => setDialog(null)} />
      )}
    </div>
  )
}
