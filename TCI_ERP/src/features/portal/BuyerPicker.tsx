/** The buyer a policyholder declares turnover with or reports overdue: those
 * they hold a limit on first, and any other company of the registry found as
 * they type — such a buyer is covered up to the discretionary limit. */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Combobox } from '../../components/ui'
import { formatAmount } from '../../lib/format'
import { useClientDeclarableBuyers, useEntitySearch } from './api'
import type { EntitySearchHit } from './types'

export interface PickedBuyer {
  id: string
  name: string
  hasLimit: boolean
}

export function BuyerPicker({
  policyId,
  value,
  onChange,
}: {
  policyId: string | undefined
  value: PickedBuyer | null
  onChange: (buyer: PickedBuyer | null) => void
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const { data: buyers } = useClientDeclarableBuyers(policyId)
  const [others, setOthers] = useState<EntitySearchHit[]>([])
  const mine = buyers ?? []
  const found = others.filter((o) => !mine.some((b) => b.entity_id === o.id))
  const known = new Set([...mine.map((b) => b.entity_id), ...found.map((o) => o.id)])

  return (
    <Combobox
      value={value?.id ?? null}
      onChange={(id) => {
        const limited = mine.find((b) => b.entity_id === id)
        const other = found.find((o) => o.id === id)
        onChange(limited ? { id: limited.entity_id, name: limited.entity_name, hasLimit: true } : other ? { id: other.id, name: other.name, hasLimit: false } : null)
      }}
      openOnFocus
      placeholder={t('portal.declarations.pickBuyer')}
      aria-label={t('limits.fields.buyer')}
      options={[
        ...mine.map((b) => ({
          id: b.entity_id,
          label: b.entity_name,
          meta: `${formatAmount(Number(b.approved_amount), locale)} ${b.currency_code}`,
        })),
        ...found.map((o) => ({ id: o.id, label: o.name, meta: t('portal.declarations.noLimit') })),
      ]}
      renderFooter={(typed, close) => (
        <OtherCompanies
          query={typed}
          known={known}
          onPick={(hit) => {
            setOthers((prev) => [...prev, hit])
            onChange({ id: hit.id, name: hit.name, hasLimit: false })
            close()
          }}
        />
      )}
    />
  )
}

function OtherCompanies({ query, known, onPick }: { query: string; known: ReadonlySet<string>; onPick: (hit: EntitySearchHit) => void }) {
  const { t } = useTranslation()
  const { data } = useEntitySearch(query)
  const hits = query.length >= 3 ? (data ?? []).filter((h) => !known.has(h.id)) : []
  if (!hits.length) return <p className="px-3 py-2 text-small text-slate-600">{t('portal.declarations.otherHint')}</p>
  return (
    <div className="py-1" data-other-companies>
      <p className="px-3 py-1 text-caption font-semibold text-slate-500">{t('portal.declarations.noLimit')}</p>
      {hits.map((h) => (
        <button
          key={h.id}
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onPick(h)}
          className="block w-full px-3 py-2 text-left text-body text-slate-800 hover:bg-slate-50"
        >
          {h.name}
          {h.registration_number && <span className="num ml-2 text-caption text-slate-500">{h.registration_number}</span>}
        </button>
      ))}
    </div>
  )
}
