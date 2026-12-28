/** The report as staff enter it: policies in force, companies of the registry. */

import { useState } from 'react'

import { useEntities } from '../entities/api'
import { EntityPicker } from '../entities/EntityPicker'
import { matchCompany } from '../entities/matchCompany'
import { usePolicies } from '../policies/api'
import { DebtReportModal } from './DebtReportModal'
import type { StaffDebt } from './model'

export function StaffDebtReport({ debts, policyId, onClose }: { debts: readonly StaffDebt[]; policyId?: string; onClose: () => void }) {
  const { data: policies } = usePolicies()
  const { data: entities } = useEntities()
  const [picked, setPicked] = useState(0)
  if (!policies || !entities) return null
  const open = policies
    .filter((p) => p.status === 'active' || p.status === 'suspended')
    .map((p) => ({ id: p.id, entity_id: p.entity_id, policy_number: p.policy_number, currency_code: p.currency_code, holder: p.legal_entities?.name }))
    .sort((a, b) => (a.holder ?? '').localeCompare(b.holder ?? '') || a.policy_number.localeCompare(b.policy_number))
  if (!open.length) return null

  return (
    <DebtReportModal
      by="staff"
      policies={open}
      debts={debts}
      policyId={policyId}
      match={async (rows) => {
        const found = new Map<number, { id: string; name: string }>()
        rows.forEach((r, i) => {
          const hit = matchCompany(r.name, r.registrationNumber, entities).exact
          if (hit) found.set(i, { id: hit.id, name: hit.name })
        })
        return found
      }}
      picker={(add, policy) => (
        <EntityPicker
          key={picked}
          value={null}
          exclude={open.filter((p) => p.id === policy).map((p) => p.entity_id)}
          onChange={(id) => {
            const company = entities.find((e) => e.id === id)
            if (!company) return
            add({ id: company.id, name: company.name })
            setPicked((n) => n + 1)
          }}
        />
      )}
      onClose={onClose}
    />
  )
}
