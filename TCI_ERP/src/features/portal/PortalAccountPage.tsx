/** «Мой профиль» — the two things a portal user maintains about themselves.
 * Both write tci.user_profiles, whose RLS is `user_id = auth.uid()`, so a
 * portal user can only ever edit their own row. */

import { useEffect, useState } from 'react'
import { DisplaySettings } from '../account/UiScalePicker'
import { DemoModeSwitch } from '../demo'
import { useTranslation } from 'react-i18next'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { useAuth } from '../../auth/AuthContext'
import { Button, Field, Input, LinkButton, PageHeader, Panel, PanelGrid, Spinner } from '../../components/ui'
import { tci } from '../../lib/supabase'
import { useMyEntity } from './api'
import { MfaSection, SessionsSection } from '../account'
import { IdleLogoutSetting } from '../account/IdleLogoutSetting'
import { MyEmailSettings } from '../clientEmails/MyEmailSettings'
import { startTour } from '../tour/registry'
import { Compass } from 'lucide-react'

interface ProfileRow {
  user_id: string
  full_name: string | null
  phone: string | null
}

function useMyProfile(userId: string | undefined) {
  return useQuery({
    queryKey: ['portal', 'profile', userId],
    enabled: Boolean(userId),
    queryFn: async (): Promise<ProfileRow | null> => {
      const { data, error } = await tci()
        .from('user_profiles')
        .select('user_id, full_name, phone')
        .eq('user_id', userId)
        .maybeSingle()
      if (error) throw error
      return (data as ProfileRow | null) ?? null
    },
  })
}

export function PortalAccountPage() {
  const { t } = useTranslation()
  const { session } = useAuth()
  const queryClient = useQueryClient()
  const userId = session?.user.id
  const { data: profile, isLoading } = useMyProfile(userId)
  const { data: entity } = useMyEntity()

  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setFullName(profile?.full_name ?? '')
    setPhone(profile?.phone ?? '')
  }, [profile])

  const save = useMutation({
    mutationFn: async () => {
      const { error: updateError } = await tci()
        .from('user_profiles')
        .update({ full_name: fullName.trim() || null, phone: phone.trim() || null })
        .eq('user_id', userId)
      if (updateError) throw updateError
    },
    onSuccess: () => {
      setSaved(true)
      void queryClient.invalidateQueries({ queryKey: ['portal', 'profile'] })
    },
    onError: () => setError(t('common.saveFailed')),
  })

  if (isLoading) return <Spinner label={t('common.loading')} />

  return (
    <div>
      <PageHeader title={t('portal.account.title')} subtitle={t('portal.account.subtitle')} />

      <PanelGrid>
        <Panel
          title={t('portal.account.contact')}
          footer={
            <>
              {error && (
                <p className="mb-3 text-small text-neg-500" role="alert">
                  {error}
                </p>
              )}
              <div className="flex items-center gap-3">
                <Button loading={save.isPending} onClick={() => save.mutate()}>
                  {t('common.save')}
                </Button>
                {saved && <span className="text-small text-pos-500">{t('portal.account.saved')}</span>}
              </div>
            </>
          }
        >
          <div className="flex flex-col gap-3">
            <Field label={t('portal.account.company')}>
              <Input value={entity?.name ?? ''} disabled readOnly />
            </Field>
            <Field label={t('portal.account.email')}>
              {/* Changing the sign-in address is an identity change, not a
                  contact detail: it goes through the people who provisioned
                  the account. */}
              <Input value={session?.user.email ?? ''} disabled readOnly />
            </Field>
            <Field label={t('portal.account.fullName')}>
              <Input
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value)
                  setSaved(false)
                }}
              />
            </Field>
            <Field label={t('portal.account.phone')}>
              <Input
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value)
                  setSaved(false)
                }}
              />
            </Field>
          </div>
        </Panel>

        <Panel title={t('portal.account.security')} hint={t('portal.account.securityHint')}>
          <LinkButton to="/change-password" variant="secondary">
            {t('account.changePassword')}
          </LinkButton>
        </Panel>

        <MyEmailSettings />

        <Panel title={t('idle.section')}>
          <IdleLogoutSetting />
        </Panel>

        <Panel title={t('account.display.title')}>
          <DisplaySettings />
          <div className="mt-4">
            <DemoModeSwitch offerSwitch={false} />
          </div>
        </Panel>

        {/* The portal's guided tour, again (features/tour). */}
        <Panel title={t('tour.ui.portalPanel')} hint={t('tour.ui.portalPanelHint')}>
          <Button variant="secondary" data-tour="tour-replay" onClick={() => startTour()}>
            <Compass aria-hidden />
            {t('tour.ui.takeTour')}
          </Button>
        </Panel>

        <MfaSection />
        <SessionsSection />
        <p className="text-small text-slate-600">{t('accessLog.note')}</p>
      </PanelGrid>
    </div>
  )
}
