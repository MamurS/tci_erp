/**
 * Admin › «Разделение ролей» (0122): whether rating, limit decisions and
 * policy terms are three jobs, two, or one. In a joined group a person acts
 * in all the group's roles they HOLD, in one workspace — so the dialog also
 * offers to give the missing roles to the people already doing one of the jobs.
 */

import { Briefcase, Gauge, Layers, ShieldCheck, SplitSquareHorizontal, UserRoundPlus } from 'lucide-react'
import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { useAuth } from '../../auth/AuthContext'
import { Badge, Button, Callout, Card, ChoiceCards, Modal, SectionTitle, useFlash } from '../../components/ui'
import { refusalOr } from '../../lib/optimistic'
import { ROLE_GROUPINGS, missingRoles } from '../../lib/roleGrouping'
import type { RoleGrouping } from '../../lib/roleGrouping'
import { tci } from '../../lib/supabase'
import { useAdminUsers } from './api'

const ICON = { separate: <SplitSquareHorizontal />, credit: <Gauge />, underwriting: <Layers /> } as const

export function RoleGroupingCard() {
  const { t } = useTranslation()
  const { grouping } = useAuth()
  const { data: users } = useAdminUsers()
  const [target, setTarget] = useState<RoleGrouping | null>(null)
  const [saved, flashSaved] = useFlash()
  const lacking = (users ?? []).filter((u) => !u.disabled && missingRoles(u.roles, grouping).length > 0)

  return (
    <Card className="flex flex-col gap-4 p-5" data-testid="role-grouping">
      <SectionTitle
        hint={t('admin.roleGrouping.hint')}
        actions={
          lacking.length ? (
            <Button variant="secondary" size="sm" onClick={() => setTarget(grouping)}>
              <UserRoundPlus />
              {t('admin.roleGrouping.giveRoles', { n: lacking.length })}
            </Button>
          ) : undefined
        }
      >
        {t('admin.roleGrouping.title')}
      </SectionTitle>
      <ChoiceCards<RoleGrouping>
        label={t('admin.roleGrouping.title')}
        columns={3}
        value={grouping}
        onChange={(next) => next !== grouping && setTarget(next)}
        options={ROLE_GROUPINGS.map((key) => ({
          key,
          icon: ICON[key],
          title: t(`admin.roleGrouping.options.${key}.title`),
          description: t(`admin.roleGrouping.options.${key}.body`),
        }))}
      />
      <ul className="grid gap-x-6 gap-y-1 text-small text-slate-600 md:grid-cols-3">
        <Job icon={<Gauge />} text={t('admin.roleGrouping.jobs.analyst')} />
        <Job icon={<ShieldCheck />} text={t('admin.roleGrouping.jobs.credit')} />
        <Job icon={<Briefcase />} text={t('admin.roleGrouping.jobs.commercial')} />
      </ul>
      {saved && <Callout tone="pos" title={t('admin.roleGrouping.saved')} />}
      {target && (
        <GroupingDialog
          target={target}
          onClose={() => setTarget(null)}
          onSaved={() => {
            setTarget(null)
            flashSaved()
          }}
        />
      )}
    </Card>
  )
}

function Job({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <li className="flex items-start gap-2 [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-slate-500">
      {icon}
      <span>{text}</span>
    </li>
  )
}

function GroupingDialog({ target, onClose, onSaved }: { target: RoleGrouping; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const { grouping, refreshRoles } = useAuth()
  const { data: users } = useAdminUsers()
  const [people, setPeople] = useState<readonly string[]>([])
  const [error, setError] = useState<string | null>(null)
  const candidates = (users ?? [])
    .filter((u) => !u.disabled)
    .map((u) => ({ user: u, missing: missingRoles(u.roles, target) }))
    .filter((c) => c.missing.length > 0)
  const changing = target !== grouping

  const save = useMutation({
    mutationFn: async () => {
      const { error: failure } = await tci().rpc('set_role_grouping', { p_grouping: target, p_people: [...people] })
      if (failure) throw failure
      await refreshRoles()
    },
    onSuccess: () => {
      void queryClient.invalidateQueries()
      onSaved()
    },
    onError: (failure) => setError(t(refusalOr(failure, 'common.saveFailed'))),
  })

  return (
    <Modal
      open
      size="form"
      icon={ICON[target]}
      title={t(changing ? 'admin.roleGrouping.confirmTitle' : 'admin.roleGrouping.giveTitle', {
        name: t(`admin.roleGrouping.options.${target}.title`),
      })}
      description={t(`admin.roleGrouping.options.${target}.effect`)}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button disabled={save.isPending || (!changing && !people.length)} onClick={() => save.mutate()}>
            {t(changing ? `admin.roleGrouping.options.${target}.action` : 'admin.roleGrouping.give')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {candidates.length > 0 && (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-small text-slate-700">{t('admin.roleGrouping.whoLacks')}</legend>
            <div className="grid gap-2 md:grid-cols-2">
              {candidates.map(({ user, missing }) => (
                <label
                  key={user.user_id}
                  className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3 has-checked:border-accent-600 has-checked:bg-accent-50"
                >
                  <input
                    type="checkbox"
                    className="mt-1 size-4"
                    checked={people.includes(user.user_id)}
                    onChange={(e) =>
                      setPeople((now) =>
                        e.target.checked ? [...now, user.user_id] : now.filter((id) => id !== user.user_id),
                      )
                    }
                  />
                  <span className="flex min-w-0 flex-col gap-1">
                    <span className="font-medium break-words text-slate-800">{user.full_name || user.email}</span>
                    <span className="flex flex-wrap gap-1">
                      {missing.map((r) => (
                        <Badge key={r} tone="accent">
                          + {t(`roles.${r}`)}
                        </Badge>
                      ))}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <Callout tone={target === 'separate' ? 'info' : 'warn'} title={t(`admin.roleGrouping.options.${target}.noteTitle`)}>
          {t(`admin.roleGrouping.options.${target}.note`)}
        </Callout>
        {error && <Callout tone="neg" title={error} />}
      </div>
    </Modal>
  )
}
