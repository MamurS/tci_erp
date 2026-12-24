/**
 * Admin › Полномочия › «Срок решения по лимиту» (migration 0105): how many
 * working days underwriting has, and the days that differ from the ordinary
 * week — religious holidays, days moved by decree. A deadline already given
 * does not move: a change here counts for the requests that come after it.
 */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { AmountInput, Button, Callout, Card, Field, Input, SectionTitle, Segmented, useFlash } from '../../components/ui'
import { parseAmount } from '../../components/ui/amount'
import { DateInput } from '../../components/ui/DateInput'
import { todayIso } from '../../components/ui/dateEntry'
import { formatDate } from '../../lib/format'
import { refusalOr } from '../../lib/optimistic'
import { tci } from '../../lib/supabase'
import { LIMIT_DECISION_DAYS } from '../limits/deadline'

const KEY = ['admin', 'limit-deadline'] as const

interface CalendarException {
  day: string
  working: boolean
  note: string | null
}

export function LimitDeadlineCard() {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const today = todayIso()
  const stored = useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const [settings, calendar] = await Promise.all([
        tci().from('workflow_settings').select('limit_decision_days').maybeSingle(),
        tci().from('calendar_exceptions').select('day, working, note').eq('active', true).gte('day', today).order('day'),
      ])
      if (settings.error) throw settings.error
      if (calendar.error) throw calendar.error
      return {
        days: (settings.data as { limit_decision_days?: number } | null)?.limit_decision_days ?? LIMIT_DECISION_DAYS.default,
        exceptions: (calendar.data ?? []) as CalendarException[],
      }
    },
  })
  const [draft, setDraft] = useState<string | null>(null)
  const [day, setDay] = useState('')
  const [kind, setKind] = useState<'off' | 'working'>('off')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saved, flashSaved] = useFlash()

  const value = draft ?? String(stored.data?.days ?? '')
  const days = parseAmount(value)
  const valid = days !== null && Number.isInteger(days) && days >= LIMIT_DECISION_DAYS.min && days <= LIMIT_DECISION_DAYS.max

  const call = useMutation({
    mutationFn: async ({ fn, args }: { fn: string; args: Record<string, unknown> }) => {
      const { error: failure } = await tci().rpc(fn, args)
      if (failure) throw failure
    },
    onMutate: () => setError(null),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
    onError: (failure) => setError(t(refusalOr(failure, 'common.saveFailed'))),
  })

  return (
    <Card className="flex flex-col gap-4 p-5">
      <SectionTitle hint={t('admin.limitDeadline.hint')}>{t('admin.limitDeadline.title')}</SectionTitle>
      {stored.isError && <Callout tone="neg" title={t('admin.limitDeadline.loadFailed')} />}
      <div className="flex flex-wrap items-end gap-3">
        <Field label={t('admin.limitDeadline.days')} className="w-56">
          <AmountInput
            decimals={0}
            value={value}
            onChange={setDraft}
            disabled={!stored.data}
          />
        </Field>
        <Button
          disabled={!valid || days === stored.data?.days}
          loading={call.isPending && call.variables.fn === 'set_limit_decision_days'}
          onClick={() =>
            call.mutate(
              { fn: 'set_limit_decision_days', args: { p_days: days } },
              { onSuccess: () => { setDraft(null); flashSaved() } },
            )
          }
        >
          {t('common.save')}
        </Button>
        {saved && <span role="status" className="pb-2 text-small text-slate-600">{t('admin.limitDeadline.saved')}</span>}
      </div>
      {draft !== null && !valid && (
        <p className="text-small text-neg-600">{t('limits.deadline.errors.days', LIMIT_DECISION_DAYS)}</p>
      )}

      <div>
        <h3 className="text-small font-semibold text-slate-700">{t('admin.limitDeadline.calendar')}</h3>
        <p className="mt-1 text-small text-slate-500">{t('admin.limitDeadline.calendarHint')}</p>
        {(stored.data?.exceptions.length ?? 0) > 0 && (
          <ul className="mt-3 divide-y divide-slate-100">
            {stored.data?.exceptions.map((x) => (
              <li key={x.day} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-small">
                <span className="font-medium whitespace-nowrap text-slate-800">{formatDate(x.day, i18n.language)}</span>
                <span className="text-slate-600">{t(`admin.limitDeadline.${x.working ? 'working' : 'off'}`)}</span>
                <span className="min-w-0 flex-1 truncate text-slate-500">{x.note}</span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    call.mutate({
                      fn: 'set_calendar_exception',
                      args: { p_day: x.day, p_working: x.working, p_note: x.note, p_active: false },
                    })
                  }
                >
                  {t('admin.limitDeadline.remove')}
                </Button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <Field label={t('admin.limitDeadline.day')} className="w-44">
            <DateInput value={day} onChange={setDay} min={today} />
          </Field>
          <Segmented
            value={kind}
            onChange={(key) => setKind(key as 'off' | 'working')}
            ariaLabel={t('admin.limitDeadline.calendar')}
            options={(['off', 'working'] as const).map((key) => ({ key, label: t(`admin.limitDeadline.${key}`) }))}
          />
          <Field label={t('admin.limitDeadline.note')} className="min-w-0 flex-1 basis-48">
            <Input value={note} maxLength={120} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <Button
            variant="secondary"
            disabled={!day}
            loading={call.isPending && call.variables.fn === 'set_calendar_exception'}
            onClick={() =>
              call.mutate(
                {
                  fn: 'set_calendar_exception',
                  args: { p_day: day, p_working: kind === 'working', p_note: note, p_active: true },
                },
                { onSuccess: () => { setDay(''); setNote('') } },
              )
            }
          >
            {t('admin.limitDeadline.add')}
          </Button>
        </div>
      </div>
      {error && <Callout tone="neg" title={error} />}
    </Card>
  )
}
