/** The writes about a collection case, each one function of the database; a
 * refusal stays in the dialog, in words. */

import { Briefcase, CalendarClock, CalendarRange, Coins, FileCheck2, Handshake, RotateCcw, Scale, ShieldCheck, Undo2, UserRound } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'

import {
  AmountInput,
  Chips,
  ChoiceCards,
  DateInput,
  Field,
  FieldGroup,
  Input,
  Select,
  Textarea,
  WriteDialog,
} from '../../components/ui'
import { todayIso } from '../../components/ui/dateEntry'
import { formatAmount, formatDate } from '../../lib/format'
import { EntityPicker } from '../entities/EntityPicker'
import { useCurrencies } from '../entities/api'
import {
  useAgreePlan,
  useCloseCollection,
  useEndPlan,
  useOpenCollection,
  useRecordCost,
  useRecordStep,
  useReopenCollection,
  useReverseCost,
  useSetConduct,
  useSetLimitation,
} from './api'
import { COST_KINDS, OUTCOMES, STAGES, STEP_KINDS, equalPayments, stageAfter, takesReference } from './model'
import type { CollectionCase, CollectionCost, CollectionOutcome, CollectionStage, Conductor, CostKind, StepKind } from './model'

function Conducting({
  by,
  agent,
  terms,
  debtorId,
  onBy,
  onAgent,
  onTerms,
}: {
  by: Conductor | null
  agent: string | null
  terms: string
  debtorId: string
  onBy: (v: Conductor) => void
  onAgent: (v: string | null) => void
  onTerms: (v: string) => void
}) {
  const { t } = useTranslation()
  const icons = { insurer: <ShieldCheck />, agent: <Briefcase />, policyholder: <UserRound /> }
  return (
    <>
      <FieldGroup label={t('collection.conduct.label')}>
        <ChoiceCards
          label={t('collection.conduct.label')}
          value={by}
          onChange={onBy}
          options={(['insurer', 'agent', 'policyholder'] as const).map((key) => ({
            key,
            icon: icons[key],
            title: t(`collection.conductors.${key}`),
            description: t(`collection.conductorHints.${key}`),
          }))}
        />
      </FieldGroup>
      {by === 'agent' && (
        <>
          <Field label={t('collection.conduct.agent')}>
            <EntityPicker value={agent} onChange={onAgent} exclude={[debtorId]} allowRequest />
          </Field>
          <Field label={t('collection.conduct.terms')} hint={t('collection.conduct.termsHint')}>
            <Input maxLength={500} value={terms} onChange={(e) => onTerms(e.target.value)} />
          </Field>
        </>
      )}
    </>
  )
}

const conductReady = (by: Conductor | null, agent: string | null) => by !== null && (by !== 'agent' || agent !== null)

export interface CollectionTarget {
  claimId?: string
  notificationId?: string
  debtorId: string
  debtorName: string
}

export function OpenCollectionDialog({ target, onClose }: { target: CollectionTarget; onClose: () => void }) {
  const { t } = useTranslation()
  const open = useOpenCollection()
  const navigate = useNavigate()
  const [by, setBy] = useState<Conductor | null>(null)
  const [agent, setAgent] = useState<string | null>(null)
  const [terms, setTerms] = useState('')
  const [next, setNext] = useState('')
  const [nextOn, setNextOn] = useState('')
  const [note, setNote] = useState('')
  return (
    <WriteDialog
      icon={<Scale />}
      title={t('collection.open.title')}
      description={target.debtorName}
      submit={t('collection.open.submit')}
      ready={conductReady(by, agent)}
      unsaved={by !== null || next !== '' || note !== ''}
      write={async () => {
        const id = await open.mutateAsync({
          claimId: target.claimId ?? null,
          notificationId: target.notificationId ?? null,
          by: by ?? 'insurer',
          agentId: by === 'agent' ? agent : null,
          agentTerms: by === 'agent' ? terms.trim() : '',
          nextAction: next.trim(),
          nextOn,
          note: note.trim(),
        })
        navigate(`/claims/collection/${id}`)
      }}
      onClose={onClose}
    >
      <Conducting
        by={by}
        agent={agent}
        terms={terms}
        debtorId={target.debtorId}
        onBy={setBy}
        onAgent={setAgent}
        onTerms={setTerms}
      />
      <NextStep action={next} day={nextOn} onAction={setNext} onDay={setNextOn} />
      <Field label={t('collection.note')}>
        <Textarea rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </WriteDialog>
  )
}

function NextStep({
  action,
  day,
  onAction,
  onDay,
}: {
  action: string
  day: string
  onAction: (v: string) => void
  onDay: (v: string) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="form-row">
      <Field label={t('collection.step.next')} hint={t('collection.step.nextHint')}>
        <Input maxLength={300} value={action} onChange={(e) => onAction(e.target.value)} />
      </Field>
      <Field label={t('collection.step.nextOn')}>
        <DateInput value={day} onChange={onDay} />
      </Field>
    </div>
  )
}

export function StepDialog({ item: c, onClose }: { item: CollectionCase; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const write = useRecordStep()
  const [kind, setKind] = useState<StepKind | null>(null)
  const [on, setOn] = useState(todayIso())
  const [note, setNote] = useState('')
  const [amount, setAmount] = useState('')
  const [shared, setShared] = useState(false)
  const [picked, setPicked] = useState<CollectionStage | null>(null)
  const [reference, setReference] = useState('')
  const [next, setNext] = useState('')
  const [nextOn, setNextOn] = useState('')
  const stage = picked ?? (kind ? stageAfter(kind, c.stage) : c.stage)
  const withAmount = kind === 'debtor_paid' || kind === 'promise'
  const value = Number(amount || 0)
  const tooMuch = kind === 'debtor_paid' && value > c.remaining
  return (
    <WriteDialog
      icon={<FileCheck2 />}
      title={t('collection.step.title')}
      description={`${c.debtor_name} · ${c.case_number}`}
      submit={t('collection.step.submit')}
      ready={
        kind !== null &&
        on !== '' &&
        !tooMuch &&
        (kind !== 'debtor_paid' || value > 0) &&
        (kind !== 'note' || note.trim() !== '')
      }
      unsaved={kind !== null || note !== '' || next !== ''}
      write={() =>
        write.mutateAsync({
          caseId: c.id,
          kind: kind ?? 'note',
          on,
          note: note.trim(),
          amount: withAmount && value > 0 ? value : null,
          shared,
          stage,
          reference: kind && takesReference(kind) ? reference.trim() : '',
          nextAction: next.trim(),
          nextOn,
        })
      }
      onClose={onClose}
    >
      <FieldGroup label={t('collection.step.what')}>
        <Chips
          label={t('collection.step.what')}
          value={kind}
          onChange={setKind}
          options={STEP_KINDS.filter((k) => k !== 'debtor_paid' || !c.claim_id).map((key) => ({
            key,
            label: t(`collection.kinds.${key}`),
          }))}
        />
      </FieldGroup>
      <div className="form-row">
        <Field label={t('collection.step.on')}>
          <DateInput value={on} max={todayIso()} onChange={setOn} />
        </Field>
        {withAmount && (
          <Field
            label={t('collection.step.amount')}
            hint={
              kind === 'debtor_paid'
                ? t('collection.step.most', {
                    amount: `${formatAmount(c.remaining, i18n.resolvedLanguage ?? 'en', 2)} ${c.currency_code}`,
                  })
                : undefined
            }
            error={tooMuch ? t('collection.errors.paidAmount') : undefined}
          >
            <AmountInput value={amount} onChange={setAmount} suffix={c.currency_code} invalid={tooMuch} />
          </Field>
        )}
        {kind && takesReference(kind) && (
          <Field label={t('collection.reference')}>
            <Input
              maxLength={200}
              placeholder={c.court_reference ?? undefined}
              value={reference}
              onChange={(e) => setReference(e.target.value)}
            />
          </Field>
        )}
        <Field label={t('collection.step.stage')}>
          <Select value={stage} onChange={(e) => setPicked(e.target.value as CollectionStage)}>
            {STAGES.map((s) => (
              <option key={s} value={s}>
                {t(`collection.stages.${s}`)}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label={t('collection.step.note')}>
        <Textarea rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <label className="form-wide flex cursor-pointer items-start gap-3 text-small text-slate-700">
        <input
          type="checkbox"
          checked={shared}
          onChange={(e) => setShared(e.target.checked)}
          className="mt-0.5 size-5 shrink-0 rounded border-slate-300 text-accent-600"
        />
        <span>
          {t('collection.step.shared')}
          <span className="block text-caption text-slate-500">{t('collection.step.sharedHint')}</span>
        </span>
      </label>
      <NextStep action={next} day={nextOn} onAction={setNext} onDay={setNextOn} />
    </WriteDialog>
  )
}

export function ConductDialog({ item: c, onClose }: { item: CollectionCase; onClose: () => void }) {
  const { t } = useTranslation()
  const write = useSetConduct()
  const [by, setBy] = useState<Conductor | null>(c.conducted_by)
  const [agent, setAgent] = useState(c.agent_entity_id)
  const [terms, setTerms] = useState(c.agent_terms ?? '')
  const [note, setNote] = useState('')
  const changed = by !== c.conducted_by || agent !== c.agent_entity_id || terms !== (c.agent_terms ?? '')
  return (
    <WriteDialog
      icon={<Handshake />}
      title={t('collection.conduct.title')}
      description={c.debtor_name}
      submit={t('collection.save')}
      ready={conductReady(by, agent) && changed}
      unsaved={changed}
      write={() =>
        write.mutateAsync({
          caseId: c.id,
          by: by ?? 'insurer',
          agentId: by === 'agent' ? agent : null,
          agentTerms: by === 'agent' ? terms.trim() : '',
          note: note.trim(),
        })
      }
      onClose={onClose}
    >
      <Conducting by={by} agent={agent} terms={terms} debtorId={c.entity_id} onBy={setBy} onAgent={setAgent} onTerms={setTerms} />
      <Field label={t('collection.note')}>
        <Textarea rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </WriteDialog>
  )
}

export function LimitationDialog({ item: c, onClose }: { item: CollectionCase; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const write = useSetLimitation()
  const [on, setOn] = useState(c.limitation_on)
  const [reason, setReason] = useState('')
  return (
    <WriteDialog
      icon={<CalendarClock />}
      title={t('collection.limitation.title')}
      description={t('collection.limitation.from', { date: formatDate(c.first_due_on, i18n.resolvedLanguage ?? 'en') })}
      submit={t('collection.save')}
      ready={on > c.first_due_on && on !== c.limitation_on && !!reason.trim()}
      unsaved={on !== c.limitation_on || reason !== ''}
      write={() => write.mutateAsync({ caseId: c.id, on, reason: reason.trim() })}
      onClose={onClose}
    >
      <p className="text-small text-slate-600">{t('collection.limitation.hint')}</p>
      <Field label={t('collection.limitation.on')}>
        <DateInput value={on} onChange={setOn} />
      </Field>
      <Field label={t('collection.limitation.reason')}>
        <Textarea rows={2} maxLength={2000} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </WriteDialog>
  )
}

export function PlanDialog({ item: c, onClose }: { item: CollectionCase; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const write = useAgreePlan()
  const [agreedOn, setAgreedOn] = useState(todayIso())
  const [total, setTotal] = useState(String(c.remaining))
  const [count, setCount] = useState('3')
  const [first, setFirst] = useState('')
  const [note, setNote] = useState('')
  // A day or an amount agreed otherwise, by its place in the row.
  const [own, setOwn] = useState<Record<number, { due_on?: string; amount?: string }>>({})
  const n = Math.min(Math.max(Number(count) || 0, 0), 60)
  const rows = equalPayments(Number(total || 0), n, first).map((r, i) => ({
    due_on: own[i]?.due_on ?? r.due_on,
    amount: own[i]?.amount ?? String(r.amount),
  }))
  const sum = Math.round(rows.reduce((s, r) => s + Number(r.amount || 0), 0) * 100) / 100
  const tooMuch = sum > c.remaining
  const money = (v: number) => `${formatAmount(v, locale, 2)} ${c.currency_code}`
  const edit = (i: number, part: { due_on?: string; amount?: string }) => setOwn({ ...own, [i]: { ...own[i], ...part } })
  const restart = (change: () => void) => {
    change()
    setOwn({})
  }
  return (
    <WriteDialog
      icon={<CalendarRange />}
      title={t('collection.plan.title')}
      description={t('collection.plan.hint')}
      submit={t('collection.plan.submit')}
      ready={
        agreedOn !== '' && rows.length > 0 && !tooMuch && rows.every((r) => Number(r.amount) > 0 && r.due_on >= agreedOn)
      }
      unsaved={first !== '' || note !== ''}
      write={() =>
        write.mutateAsync({
          caseId: c.id,
          agreedOn,
          payments: rows.map((r) => ({ due_on: r.due_on, amount: Number(r.amount) })),
          note: note.trim(),
        })
      }
      onClose={onClose}
    >
      <div className="form-row">
        <Field label={t('collection.plan.agreedOn')}>
          <DateInput value={agreedOn} max={todayIso()} onChange={setAgreedOn} />
        </Field>
        <Field label={t('collection.plan.total')} hint={t('collection.step.most', { amount: money(c.remaining) })}>
          <AmountInput value={total} onChange={(v) => restart(() => setTotal(v))} suffix={c.currency_code} />
        </Field>
        <Field label={t('collection.plan.count')}>
          <Input
            inputMode="numeric"
            maxLength={2}
            value={count}
            onChange={(e) => restart(() => setCount(e.target.value.replace(/\D/g, '')))}
          />
        </Field>
        <Field label={t('collection.plan.first')}>
          <DateInput value={first} onChange={(v) => restart(() => setFirst(v))} />
        </Field>
      </div>
      {rows.length > 0 && (
        <FieldGroup
          label={t('collection.plan.payments')}
          hint={t('collection.plan.sum', { amount: money(sum) })}
          error={tooMuch ? t('collection.errors.planAmount') : undefined}
          className="form-wide"
        >
          <ol className="grid gap-3 sm:grid-cols-2">
            {rows.map((r, i) => (
              <li key={i} className="grid grid-cols-[1.5rem_minmax(0,1fr)_minmax(0,1fr)] items-center gap-2">
                <span className="text-small text-slate-500 tabular-nums">{i + 1}</span>
                <DateInput
                  aria-label={t('collection.plan.dayOf', { n: i + 1 })}
                  value={r.due_on}
                  onChange={(v) => edit(i, { due_on: v })}
                />
                <AmountInput
                  aria-label={t('collection.plan.amountOf', { n: i + 1 })}
                  value={r.amount}
                  onChange={(v) => edit(i, { amount: v })}
                />
              </li>
            ))}
          </ol>
        </FieldGroup>
      )}
      <Field label={t('collection.note')}>
        <Textarea rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </WriteDialog>
  )
}

export function CostDialog({ item: c, onClose }: { item: CollectionCase; onClose: () => void }) {
  const { t } = useTranslation()
  const write = useRecordCost()
  const { data: currencies } = useCurrencies()
  const [kind, setKind] = useState<CostKind | null>(null)
  const [amount, setAmount] = useState('')
  const [currency, setCurrency] = useState(c.currency_code)
  const [paidOn, setPaidOn] = useState(todayIso())
  const [reference, setReference] = useState('')
  const [note, setNote] = useState('')
  return (
    <WriteDialog
      icon={<Coins />}
      title={t('collection.costs.title')}
      description={`${c.debtor_name} · ${c.case_number}`}
      submit={t('collection.costs.submit')}
      ready={kind !== null && Number(amount || 0) > 0 && paidOn !== '' && !!reference.trim()}
      unsaved={kind !== null || amount !== '' || reference !== ''}
      write={() =>
        write.mutateAsync({
          caseId: c.id,
          kind: kind ?? 'other',
          amount: Number(amount),
          currency,
          paidOn,
          reference: reference.trim(),
          note: note.trim(),
        })
      }
      onClose={onClose}
    >
      <FieldGroup label={t('collection.costs.what')}>
        <Chips
          label={t('collection.costs.what')}
          value={kind}
          onChange={setKind}
          options={COST_KINDS.map((key) => ({ key, label: t(`collection.costKinds.${key}`) }))}
        />
      </FieldGroup>
      <div className="form-row">
        <Field label={t('collection.step.amount')}>
          <AmountInput value={amount} onChange={setAmount} />
        </Field>
        <Field label={t('collection.costs.currency')}>
          <Select value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {(currencies ?? [{ code: c.currency_code }]).map((y) => (
              <option key={y.code} value={y.code}>
                {y.code}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('collection.costs.paidOn')}>
          <DateInput value={paidOn} max={todayIso()} onChange={setPaidOn} />
        </Field>
        <Field label={t('collection.costs.reference')}>
          <Input maxLength={200} value={reference} onChange={(e) => setReference(e.target.value)} />
        </Field>
      </div>
      <Field label={t('collection.note')}>
        <Textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </WriteDialog>
  )
}

/** One reason, one outcome: ending a plan, reversing a cost, reopening. */
export function ReasonDialog({
  target,
  onClose,
}: {
  target: { do: 'endPlan' | 'reopen'; item: CollectionCase } | { do: 'reverseCost'; cost: CollectionCost }
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const end = useEndPlan()
  const reopen = useReopenCollection()
  const reverse = useReverseCost()
  const [reason, setReason] = useState('')
  const text = reason.trim()
  return (
    <WriteDialog
      icon={target.do === 'reopen' ? <RotateCcw /> : <Undo2 />}
      title={t(`collection.reasons.${target.do}.title`)}
      description={
        target.do === 'reverseCost'
          ? `${t(`collection.costKinds.${target.cost.kind}`)} · ${formatAmount(target.cost.amount, i18n.resolvedLanguage ?? 'en', 2)} ${target.cost.currency_code}`
          : target.item.debtor_name
      }
      submit={t(`collection.reasons.${target.do}.submit`)}
      danger={target.do !== 'reopen'}
      ready={text !== ''}
      unsaved={text !== ''}
      write={() =>
        target.do === 'reverseCost'
          ? reverse.mutateAsync({ id: target.cost.id, note: text })
          : (target.do === 'endPlan' ? end : reopen).mutateAsync({ caseId: target.item.id, reason: text })
      }
      onClose={onClose}
    >
      <p className="text-small text-slate-600">{t(`collection.reasons.${target.do}.hint`)}</p>
      <Field label={t('collection.reason')}>
        <Textarea rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </WriteDialog>
  )
}

export function CloseDialog({ item: c, onClose }: { item: CollectionCase; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const write = useCloseCollection()
  const [outcome, setOutcome] = useState<CollectionOutcome | null>(c.remaining <= 0 ? 'paid' : null)
  const [note, setNote] = useState('')
  const left = `${formatAmount(c.remaining, i18n.resolvedLanguage ?? 'en', 2)} ${c.currency_code}`
  return (
    <WriteDialog
      icon={<FileCheck2 />}
      title={t('collection.close.title')}
      description={`${c.debtor_name} · ${c.case_number}`}
      submit={t('collection.close.submit')}
      ready={outcome !== null && (outcome === 'paid' || !!note.trim())}
      unsaved={note !== ''}
      write={() => write.mutateAsync({ caseId: c.id, outcome: outcome ?? 'stopped', note: note.trim() })}
      onClose={onClose}
    >
      <FieldGroup label={t('collection.close.outcome')} hint={c.remaining > 0 ? t('collection.close.left', { amount: left }) : undefined}>
        <ChoiceCards
          label={t('collection.close.outcome')}
          columns={2}
          value={outcome}
          onChange={setOutcome}
          options={OUTCOMES.map((key) => ({
            key,
            title: t(`collection.outcomes.${key}`),
            description: t(`collection.outcomeHints.${key}`),
            tone: key === 'paid' ? ('success' as const) : key === 'uncollectable' ? ('danger' as const) : undefined,
            disabled: key === 'paid' && c.remaining > 0,
            reason: t('collection.errors.notPaid'),
          }))}
        />
      </FieldGroup>
      <Field label={t(outcome === 'paid' ? 'collection.note' : 'collection.reason')}>
        <Textarea rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </WriteDialog>
  )
}
