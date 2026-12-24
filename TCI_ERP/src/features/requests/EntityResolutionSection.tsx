/** Entity resolution: package buyers still entered as a bare name. Each row
 * either picks an existing company (dedup rules already applied in the
 * registry) or creates one inline through the ordinary registry form, which
 * carries the Phase 3a dedup-on-entry checks. */

import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge, Button, Card, SectionTitle } from '../../components/ui'
import { useAuth } from '../../auth/AuthContext'
import { useEntities } from '../entities/api'
import { EntityPicker } from '../entities/EntityPicker'
import { EntityFormModal } from '../entities/EntityFormModal'
import { matchCompany } from '../entities/matchCompany'
import type { Candidate } from '../entities/matchCompany'
import { useResolveRequestBuyer } from './api'
import { refusalOr } from '../../lib/optimistic'
import { useCountryName } from '../portfolio/useCountryName'
import { canResolveBuyers } from './machine'
import { resolutionSeed } from './resolutionSeed'
import type { InsuranceRequestWithRefs, RequestBuyerWithRefs } from './types'

export function EntityResolutionSection({
  request,
  buyers,
}: {
  request: InsuranceRequestWithRefs
  buyers: readonly RequestBuyerWithRefs[]
}) {
  const { t } = useTranslation()
  const { roles } = useAuth()
  const { data: entities } = useEntities()
  const resolve = useResolveRequestBuyer(request.id)
  const [linking, setLinking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const unresolved = buyers.filter(
    (b) => b.entity_id === null || b.resolution_status === 'pending_entity',
  )

  // Companies of this package are taken; the rest of the registry is searched.
  const registry = useMemo(() => {
    const taken = new Set([request.entity_id, ...buyers.map((b) => b.entity_id)])
    return (entities ?? []).filter((e) => !taken.has(e.id))
  }, [entities, buyers, request.entity_id])

  // Once everything is resolved the section has nothing to say.
  if (!unresolved.length) return null

  const found = unresolved.map((b) => ({ buyer: b, ...matchCompany(b.proposed_name, null, registry) }))
  const exact = found.filter((f) => f.exact && found.filter((o) => o.exact?.id === f.exact!.id).length === 1)
  const mayResolve = canResolveBuyers(roles)
  const linkAll = async () => {
    setError(null)
    setLinking(true)
    try {
      for (const f of exact) await resolve.mutateAsync({ buyerRowId: f.buyer.id, entityId: f.exact!.id })
    } catch (failure) {
      setError(t(refusalOr(failure, 'requests.resolveFailed')))
    } finally {
      setLinking(false)
    }
  }

  return (
    <Card className="border-warn-500/30 p-5">
      <SectionTitle
        className="mb-3"
        hint={t('requests.entityResolutionHint')}
        actions={
          <span className="flex flex-wrap items-center gap-2">
            {mayResolve && exact.length > 1 && (
              <Button size="sm" loading={linking} onClick={() => void linkAll()}>
                {t('requests.resolve.linkAll', { count: exact.length })}
              </Button>
            )}
            <Badge tone="warn">{unresolved.length}</Badge>
          </span>
        }
      >
        {t('requests.entityResolution')}
      </SectionTitle>

      {error && (
        <p className="mb-3 text-small text-neg-500" role="alert">
          {error}
        </p>
      )}
      <div className="flex flex-col gap-2">
        {found.map(({ buyer, exact: same, near }) => (
          <ResolveRow
            key={buyer.id}
            requestId={request.id}
            buyer={buyer}
            suggestions={same ? [same] : near}
            certain={same !== null}
            disabled={!mayResolve}
          />
        ))}
      </div>
    </Card>
  )
}

function ResolveRow({
  requestId,
  buyer,
  suggestions,
  certain,
  disabled,
}: {
  requestId: string
  buyer: RequestBuyerWithRefs
  suggestions: readonly Candidate[]
  /** The first of them is this very name (or number). */
  certain: boolean
  disabled: boolean
}) {
  const { t } = useTranslation()
  const countryName = useCountryName()
  const resolve = useResolveRequestBuyer(requestId)
  const { data: entities } = useEntities()
  // Focusing the picker searches for the given name, trimmed of its legal
  // form until the registry finds something (resolutionSeed.ts).
  const seed = useMemo(
    () => resolutionSeed(buyer.proposed_name, (entities ?? []).map((e) => e.name)),
    [buyer.proposed_name, entities],
  )

  const [entityId, setEntityId] = useState<string | null>(buyer.entity_id)
  const [createOpen, setCreateOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const link = async (id: string | null) => {
    if (!id) return
    setError(null)
    try {
      await resolve.mutateAsync({ buyerRowId: buyer.id, entityId: id })
    } catch (failure) {
      // A sanctioned company cannot join a package (0085): said by name.
      setError(t(refusalOr(failure, 'requests.resolveFailed')))
    }
  }

  // Why «Связать» cannot be pressed yet, said under the row and on hover.
  const blockedReason = disabled
    ? t('requests.resolve.notAllowed')
    : !entityId && !suggestions.length
      ? t('requests.resolve.pickFirst')
      : null

  return (
    <div className="rounded-md border border-slate-200 p-3">
      <p className="mb-2 text-small">
        <span className="font-medium text-slate-800">
          {buyer.proposed_name ?? t('requests.unnamedBuyer')}
        </span>
      </p>
      {!disabled && suggestions.length > 0 && (
        <div className="mb-3 flex flex-col gap-2" data-suggestions>
          <p className="text-caption text-slate-500">{t(certain ? 'requests.resolve.same' : 'requests.resolve.similar')}</p>
          {suggestions.map((s) => (
            <button
              key={s.id}
              type="button"
              disabled={resolve.isPending}
              onClick={() => void link(s.id)}
              className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-left transition-colors hover:border-accent-600 hover:bg-accent-50 focus-visible:outline-2 focus-visible:outline-accent-500 disabled:opacity-50"
            >
              <span className="min-w-0">
                <span className="block text-body font-medium wrap-anywhere text-slate-900">{s.name}</span>
                <span className="block text-caption text-slate-500">
                  {[countryName(s.country_code), s.registration_number].filter(Boolean).join(' · ')}
                </span>
              </span>
              <span className="text-small font-semibold text-accent-700">{t('data.link.use')}</span>
            </button>
          ))}
        </div>
      )}
      <div className="grid items-center gap-2 sm:grid-cols-[minmax(0,32rem)_auto]">
        <EntityPicker
          value={entityId}
          onChange={setEntityId}
          seedQuery={seed}
          requestName={buyer.proposed_name ?? undefined}
          allowRequest
          disabled={disabled}
          aria-label={t('requests.resolve.pickerLabel', { name: buyer.proposed_name ?? '' })}
        />
        <div className="flex gap-2">
          <span title={blockedReason ?? undefined} className="inline-flex">
            <Button
              size="sm"
              onClick={() => void link(entityId)}
              disabled={disabled || !entityId}
              loading={resolve.isPending}
            >
              {t('requests.actions.resolve')}
            </Button>
          </span>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setCreateOpen(true)}
            disabled={disabled}
          >
            {t('requests.actions.createCompany')}
          </Button>
        </div>
      </div>
      {blockedReason && <p className="mt-2 text-caption text-slate-500">{blockedReason}</p>}
      {error && (
        <p className="mt-2 text-small text-neg-500" role="alert">
          {error}
        </p>
      )}
      {/* A company created here resolves this buyer straight away - the
          user never leaves the submission. */}
      <EntityFormModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        prefill={{ name: buyer.proposed_name ?? '' }}
        onCreated={(entity) => {
          setEntityId(entity.id)
          void resolve
            .mutateAsync({ buyerRowId: buyer.id, entityId: entity.id })
            .catch((failure: unknown) => setError(t(refusalOr(failure, 'requests.resolveFailed'))))
        }}
      />
    </div>
  )
}
