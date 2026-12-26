/** Which policy: shown only when the policyholder has more than one in force. */

import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Select } from '../../components/ui'
import { useMyPolicies } from './api'
import type { ClientPolicy } from './types'

// eslint-disable-next-line react-refresh/only-export-components -- the hook and its control are one thing
export function useActivePolicy() {
  const { data } = useMyPolicies()
  const policies = useMemo(() => (data ?? []).filter((p) => p.status === 'active'), [data])
  const [id, setId] = useState<string | null>(null)
  return { policies, policy: policies.find((p) => p.id === id) ?? policies[0] ?? null, choose: setId }
}

export function PolicyChoice({ policies, value, onChange }: { policies: readonly ClientPolicy[]; value: string; onChange: (id: string) => void }) {
  const { t } = useTranslation()
  if (policies.length < 2) return null
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)} aria-label={t('portal.limits.policy')}>
      {policies.map((p) => (
        <option key={p.id} value={p.id}>
          {p.policy_number} ({p.currency_code})
        </option>
      ))}
    </Select>
  )
}
