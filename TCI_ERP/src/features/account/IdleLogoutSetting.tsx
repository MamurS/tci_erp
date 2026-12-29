/** «Автовыход»: after how many minutes without work this person is signed
 * out. The list ends at the maximum admin set for everybody (0150). */

import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { useAuth } from '../../auth/AuthContext'
import { IDLE_KEY, useIdleLimits } from '../../auth/idleLimits'
import { IDLE_FALLBACK, choicesWithin } from '../../auth/idle'
import { Field, Select } from '../../components/ui'
import { tci } from '../../lib/supabase'

export function IdleLogoutSetting() {
  const { t } = useTranslation()
  const { session } = useAuth()
  const userId = session?.user.id
  const queryClient = useQueryClient()
  const limits = useIdleLimits()
  const { own, max, minutes } = limits.data ?? IDLE_FALLBACK
  const [failed, setFailed] = useState(false)
  const save = useMutation({
    mutationFn: async (next: number | null) => {
      const { error } = await tci().from('user_profiles').update({ idle_logout_minutes: next }).eq('user_id', userId)
      if (error) throw error
    },
    onMutate: () => setFailed(false),
    onSuccess: (_data, next) =>
      queryClient.setQueryData([...IDLE_KEY, userId], { own: next, max, minutes: Math.min(max, next ?? max) }),
    onError: () => setFailed(true),
  })
  // A choice above a maximum lowered since then reads as the maximum.
  const value = save.isPending ? save.variables : own !== null && own <= max ? own : null

  return (
    <div className="flex flex-col gap-2">
      <Field label={t('idle.after')} className="max-w-sm">
        <Select
          value={value ?? ''}
          disabled={!limits.data || save.isPending}
          onChange={(e) => save.mutate(e.target.value ? Number(e.target.value) : null)}
        >
          <option value="">{t('idle.asEverybody', { time: t('idle.minutes', { count: max }) })}</option>
          {choicesWithin(max)
            .filter((m) => m < max || m === own)
            .map((m) => (
              <option key={m} value={m}>
                {t('idle.minutes', { count: m })}
              </option>
            ))}
        </Select>
      </Field>
      <p className="text-small text-slate-600">{t('idle.hint', { time: t('idle.minutes', { count: minutes }) })}</p>
      {(failed || limits.isError) && (
        <p className="text-small text-neg-600" role="alert">
          {t(failed ? 'common.saveFailed' : 'idle.loadFailed')}
        </p>
      )}
    </div>
  )
}
