/** «Create user» — admin form (any roles) and the client-only variant sales
 * and commercial underwriting use from a company card.
 *
 * The role restriction is enforced by the service; this form simply does not
 * offer what the caller may not do, so a denial is a bug rather than a
 * routine outcome.
 */

import { useEffect, useState } from 'react'
import {
  Banknote,
  BriefcaseBusiness,
  Database,
  Gauge,
  Handshake,
  Landmark,
  ShieldAlert,
  ShieldCheck,
  UserCog,
  UserRound,
  UserRoundCheck,
  UserRoundPlus,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button, Field, FieldGroup, Input, Modal } from '../../components/ui'
import { useAuth } from '../../auth/AuthContext'
import { USER_ROLES } from '../../lib/roles'
import type { UserRole } from '../../lib/roles'
import { canProvisionAnyRole } from './provisioningAccess'
import { EntityPicker } from '../entities/EntityPicker'
import { useCreateUser } from './provisioningApi'
import { provisioningErrorKey } from './provisioningErrors'
import { TempPasswordPanel } from './TempPasswordPanel'
import type { ProvisionedUser } from '../../lib/provisioning'

interface CreateUserModalProps {
  open: boolean
  onClose: () => void
  /** Locks the form to a client user of this company (the company card
   * flow). Omit for the admin flow, which chooses roles freely. */
  lockedEntityId?: string
}

const ROLE_ICON: Record<UserRole, LucideIcon> = {
  admin: UserCog,
  sales: Handshake,
  commercial_underwriter: BriefcaseBusiness,
  credit_underwriter: ShieldCheck,
  credit_analyst: Gauge,
  claims: ShieldAlert,
  information_manager: Database,
  general_director: Landmark,
  finance_director: Banknote,
  client: UserRound,
}

export function CreateUserModal({
  open,
  onClose,
  lockedEntityId,
}: CreateUserModalProps) {
  const { t } = useTranslation()
  const { roles: callerRoles } = useAuth()
  const createUser = useCreateUser()

  // Sales and commercial underwriting may create client users only, so the
  // role picker is not shown to them at all. Same rule as the service.
  const clientOnly = Boolean(lockedEntityId) || !canProvisionAnyRole(callerRoles)

  const [email, setEmail] = useState('')
  const [fullName, setFullName] = useState('')
  const [selectedRoles, setSelectedRoles] = useState<UserRole[]>(['client'])
  const [entityId, setEntityId] = useState('')
  const [errorKey, setErrorKey] = useState<string | null>(null)
  const [result, setResult] = useState<ProvisionedUser | null>(null)

  useEffect(() => {
    if (!open) return
    setEmail('')
    setFullName('')
    setSelectedRoles(clientOnly ? ['client'] : ['client'])
    setEntityId(lockedEntityId ?? '')
    setErrorKey(null)
    setResult(null)
  }, [open, clientOnly, lockedEntityId])

  const needsEntity = selectedRoles.includes('client')

  const valid =
    /.+@.+\..+/.test(email.trim()) &&
    selectedRoles.length > 0 &&
    (!needsEntity || Boolean(entityId))

  const submit = async () => {
    if (!valid) return
    setErrorKey(null)
    try {
      const created = await createUser.mutateAsync({
        email: email.trim(),
        full_name: fullName.trim() || null,
        roles: selectedRoles,
        entity_id: needsEntity ? entityId : null,
      })
      setResult(created)
    } catch (error) {
      setErrorKey(provisioningErrorKey(error))
    }
  }

  // Once the credentials are on screen the form is done: the only action
  // left is to acknowledge them.
  if (result) {
    return (
      <Modal open={open} onClose={onClose} tone="success" icon={<UserRoundCheck />} title={t('provisioning.userCreated')}>
        <TempPasswordPanel user={result} onDismiss={onClose} />
      </Modal>
    )
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size={clientOnly ? 'md' : 'lg'}
      icon={<UserRoundPlus />}
      description={t('provisioning.createHint')}
      title={clientOnly ? t('provisioning.inviteClient') : t('provisioning.createUser')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button onClick={() => void submit()} disabled={!valid} loading={createUser.isPending}>
            {t('provisioning.create')}
          </Button>
        </>
      }
    >
      <div className="flex min-w-0 flex-col gap-5">
        <div className="grid gap-5 sm:grid-cols-2">
        <Field label={t('provisioning.fields.email')}>
          <Input
            type="email"
            autoComplete="off"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="user@example.com"
          />
        </Field>
        <Field label={t('provisioning.fields.fullName')}>
          <Input value={fullName} onChange={(e) => setFullName(e.target.value)} />
        </Field>
        </div>

        {clientOnly ? (
          <p className="text-small text-slate-500">{t('provisioning.clientOnlyHint')}</p>
        ) : (
          <FieldGroup label={t('provisioning.fields.roles')} hint={t('provisioning.rolesHint')}>
            <div className="grid gap-2 sm:grid-cols-2">
              {USER_ROLES.map((role) => {
                const active = selectedRoles.includes(role)
                const Icon = ROLE_ICON[role]
                return (
                  <button
                    key={role}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      // `client` is held alone (0062): choosing it leaves the
                      // rest, choosing another leaves it.
                      setSelectedRoles((prev) =>
                        prev.includes(role)
                          ? prev.filter((r) => r !== role)
                          : role === 'client'
                            ? ['client']
                            : [...prev.filter((r) => r !== 'client'), role],
                      )
                    }
                    className={`flex min-w-0 items-start gap-3 rounded-xl border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-500 ${
                      active
                        ? 'border-accent-600 bg-accent-50 ring-1 ring-accent-600'
                        : 'border-slate-200 bg-white hover:border-slate-400'
                    }`}
                  >
                    <Icon aria-hidden className="mt-0.5 size-5 shrink-0 text-accent-700" />
                    <span className="min-w-0">
                      <span className="block text-body font-semibold text-slate-800">{t(`roles.${role}`)}</span>
                      <span className="block text-caption text-slate-600">{t(`roles.descriptions.${role}`)}</span>
                    </span>
                  </button>
                )
              })}
            </div>
          </FieldGroup>
        )}

        {/* A client user is meaningless without its company; the service
            rejects the pair being wrong either way. */}
        {needsEntity && !lockedEntityId && (
          <Field label={t('provisioning.fields.company')}>
            <EntityPicker value={entityId || null} onChange={(id) => setEntityId(id ?? '')} />
          </Field>
        )}

        {errorKey && (
          <p className="text-small text-neg-500" role="alert">
            {t(`provisioning.errors.${errorKey}`)}
          </p>
        )}
      </div>
    </Modal>
  )
}
