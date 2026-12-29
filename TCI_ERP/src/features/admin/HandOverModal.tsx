/** Admin hands the open tasks of a person who no longer works here — or no
 * longer holds the role — to colleagues, department by department (0146).
 * Opened from the person's menu, and by itself after disabling somebody who
 * leaves tasks behind. */

import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Send } from 'lucide-react'

import { Button, Callout, EmptyState, Field, Modal, Select, Spinner, Textarea } from '../../components/ui'
import { refusalKey } from '../../lib/refusals'
import { useTaskSubjects } from '../agenda/api'
import { mergeTasks } from '../agenda/board'
import { rowTitle } from '../agenda/rowText'
import type { AdminUser } from './api'
import { useHandOverTasks, useTasksLeftBy } from './api'
import { handOverGroups } from './handOver'
import type { HandOverGroup } from './handOver'

const keyOf = (group: HandOverGroup) => group.role ?? 'personal'

export function HandOverModal({ user, onClose }: { user: AdminUser; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const { data: left, isLoading, error: loadError } = useTasksLeftBy(user.user_id)
  const subjects = useTaskSubjects(left?.tasks)
  const handOver = useHandOverTasks()
  const [chosen, setChosen] = useState<Record<string, string>>({})
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(0)
  const name = user.full_name?.trim() || user.email

  const groups = useMemo(() => (left ? handOverGroups(left) : []), [left])
  const ready = groups.filter((g) => g.people.some((p) => p.user_id === chosen[keyOf(g)]))
  const count = ready.reduce((n, g) => n + g.tasks.length, 0)

  const submit = async () => {
    setError(null)
    let moved = 0
    try {
      for (const group of ready)
        // The database takes at most 200 at a time.
        for (let i = 0; i < group.tasks.length; i += 200)
          moved += await handOver.mutateAsync({
            from: user.user_id,
            taskIds: group.tasks.slice(i, i + 200).map((task) => task.id),
            to: chosen[keyOf(group)],
            note: note.trim() || null,
          })
      if (ready.length === groups.length) onClose()
    } catch (failure) {
      setError(t(refusalKey(failure)))
    }
    setDone((n) => n + moved)
  }

  return (
    <Modal
      open
      size={groups.length ? 'lg' : 'md'}
      icon={<Send />}
      title={t('admin.handOver.title', { name })}
      description={groups.length ? t('admin.handOver.intro') : undefined}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          {groups.length > 0 && (
            <Button loading={handOver.isPending} disabled={count === 0} onClick={() => void submit()}>
              {t('admin.handOver.submit', { count })}
            </Button>
          )}
        </>
      }
    >
      {(error || loadError) && <Callout tone="neg" title={error ?? t(refusalKey(loadError))} />}
      {done > 0 && groups.length > 0 && <Callout tone="pos" title={t('agenda.transfer.done', { count: done })} />}
      {isLoading && <Spinner label={t('common.loading')} />}
      {left && groups.length === 0 && (
        <EmptyState
          pictogram="allDone"
          title={t('admin.handOver.nothing')}
          hint={left.own > 0 ? t('admin.handOver.stillWorks', { count: left.own }) : undefined}
        />
      )}
      {groups.map((group) => (
        <section
          key={keyOf(group)}
          data-hand-over={keyOf(group)}
          className="grid min-w-0 gap-x-6 gap-y-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-2"
        >
          <div className="min-w-0">
            <h3 className="text-body font-semibold text-slate-800">
              {group.role ? t(`roles.${group.role}`) : t('admin.handOver.personal')}
              <span className="num ml-2 font-normal text-slate-500">{group.tasks.length}</span>
            </h3>
            <ul className="scrollbar-thin mt-2 flex max-h-48 flex-col gap-1 overflow-y-auto text-small text-slate-600">
              {mergeTasks(group.tasks, new Date()).map((row) => (
                <li key={row.key}>{rowTitle(row, t, i18n.language, subjects.data, null)}</li>
              ))}
            </ul>
          </div>
          <Field
            label={t('agenda.transfer.to')}
            hint={group.people.length === 0 ? t('admin.handOver.nobody') : undefined}
          >
            <Select
              value={chosen[keyOf(group)] ?? ''}
              disabled={group.people.length === 0}
              onChange={(e) => {
                const to = e.target.value
                setChosen((current) => ({ ...current, [keyOf(group)]: to }))
              }}
            >
              <option value="">{t('agenda.transfer.choose')}</option>
              {group.people.map((p) => (
                <option key={p.user_id} value={p.user_id}>
                  {p.full_name?.trim() || p.email}
                </option>
              ))}
            </Select>
          </Field>
        </section>
      ))}
      {left && left.staying > 0 && (
        <p className="text-small text-slate-600">{t('admin.handOver.staying', { count: left.staying })}</p>
      )}
      {groups.length > 0 && (
        <Field label={t('agenda.transfer.note')} hint={t('agenda.transfer.noteHint')}>
          <Textarea rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      )}
    </Modal>
  )
}
