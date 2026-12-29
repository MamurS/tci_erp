/** Admin › «Безопасность» › «Автовыход»: the longest time without work, for
 * everybody (0150). People may choose less for themselves, never more. */

import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { IDLE_KEY, useIdleLimits } from '../../auth/idleLimits'
import { IDLE_CHOICES } from '../../auth/idle'
import { Button, Callout, Card, Field, SectionTitle, Select, useFlash } from '../../components/ui'
import { refusalOr } from '../../lib/optimistic'
import { tci } from '../../lib/supabase'

export function IdleLogoutCard() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const limits = useIdleLimits()
  const [draft, setDraft] = useState<number | null>(null)
  const [saved, flashSaved] = useFlash()
  const max = limits.data?.max
  const value = draft ?? max
  const save = useMutation({
    mutationFn: async (minutes: number) => {
      const { error } = await tci().rpc('set_idle_logout_max', { p_minutes: minutes })
      if (error) throw error
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: IDLE_KEY })
      setDraft(null)
      flashSaved()
    },
  })

  return (
    <Card className="flex flex-col gap-4 p-4" data-idle-card>
      <SectionTitle hint={t('idle.admin.hint')}>{t('idle.section')}</SectionTitle>
      <div className="flex flex-wrap items-end gap-3">
        <Field label={t('idle.admin.max')} className="w-72 max-w-full">
          <Select value={value ?? ''} disabled={!max} onChange={(e) => setDraft(Number(e.target.value))}>
            {IDLE_CHOICES.map((m) => (
              <option key={m} value={m}>
                {t('idle.minutes', { count: m })}
              </option>
            ))}
          </Select>
        </Field>
        <Button disabled={!value || value === max} loading={save.isPending} onClick={() => save.mutate(value!)}>
          {t('common.save')}
        </Button>
        {saved && (
          <span role="status" className="pb-2 text-small text-slate-600">
            {t('idle.admin.saved')}
          </span>
        )}
      </div>
      {(value ?? 0) > 30 && <Callout tone="warn" title={t('idle.admin.long')} />}
      {(save.isError || limits.isError) && (
        <Callout tone="neg" title={t(save.isError ? refusalOr(save.error, 'common.saveFailed') : 'idle.loadFailed')} />
      )}
    </Card>
  )
}
