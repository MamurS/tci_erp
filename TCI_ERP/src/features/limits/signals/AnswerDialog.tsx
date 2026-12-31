/** What happened at one buyer, and the underwriter's answer to it. */

import { ArrowUpRight, Eye, Radar, Scissors, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router-dom'

import { useAuth } from '../../../auth/AuthContext'
import { canAccessPath } from '../../../components/layout/navigation'
import {
  Badge,
  Button,
  Callout,
  ChoiceCards,
  DateInput,
  Field,
    LinkButton,
  Modal,
  Textarea,
} from '../../../components/ui'
import { todayIso } from '../../../components/ui/dateEntry'
import { formatCompact, formatDate, formatMoment } from '../../../lib/format'
import { refusalOr } from '../../../lib/optimistic'
import { useAnswerSignals } from './api'
import { LEVEL_TONE, NEXT_LOOK_DAYS, OUTCOMES, answerReady, mayAnswer, seenMarks, signalPath } from './model'
import type { Outcome, WatchedBuyer } from './model'
import { useSignalText } from './words'
import { BuyerGrade } from '../../entities/rating/BuyerGrade'

const inDays = (days: number) => {
  const d = new Date(`${todayIso()}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

const LOOK = {
  keep: { icon: <ShieldCheck />, tone: 'success' },
  watch: { icon: <Eye />, tone: 'warning' },
  cut: { icon: <Scissors />, tone: 'danger' },
} as const

export function AnswerDialog({ buyer, onClose }: { buyer: WatchedBuyer; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const text = useSignalText()
  const navigate = useNavigate()
  const { roles } = useAuth()
  const answer = useAnswerSignals()
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [note, setNote] = useState('')
  const [nextOn, setNextOn] = useState('')
  const [error, setError] = useState<string | null>(null)
  // The facts as they were when the dialog opened: only these are answered.
  const [seen] = useState(() => seenMarks(buyer))
  const may = mayAnswer(roles)
  const limits = `/entities/${buyer.entity_id}?tab=limits`
  const last = buyer.last_review

  const choose = (next: Outcome) => {
    setOutcome(next)
    setNextOn(next === 'watch' ? nextOn || inDays(NEXT_LOOK_DAYS) : '')
  }
  const save = async () => {
    if (!outcome) return
    setError(null)
    try {
      await answer.mutateAsync({ entityId: buyer.entity_id, outcome, note, seen, nextOn })
      // Cutting is a decision of its own, made on the limits.
      if (outcome === 'cut') navigate(limits)
      else onClose()
    } catch (failure) {
      setError(refusalOr(failure, 'common.saveFailed'))
    }
  }

  return (
    <Modal
      beside
      open
      size="form"
      icon={<Radar />}
      title={buyer.name}
      description={t('limits.signals.book', {
        limits: t('limits.signals.limits', { count: buyer.limits_count }),
        holders: t('limits.signals.holders', { count: buyer.policyholders_count }),
        amount: `${formatCompact(buyer.exposure_uzs, locale)} UZS`,
      })}
      unsaved={note.trim() !== '' || outcome !== null}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <LinkButton variant="secondary" to={limits}>
            {t('limits.signals.openLimits')}
          </LinkButton>
          {may && (
            <Button
              variant={outcome === 'cut' ? 'danger' : 'primary'}
              onClick={() => void save()}
              loading={answer.isPending}
              disabled={!answerReady(outcome, note, nextOn, todayIso())}
            >
              {t(outcome ? `limits.signals.outcomes.${outcome}.submit` : 'limits.signals.save')}
            </Button>
          )}
        </>
      }
    >
      {error && <Callout tone="neg" title={t(error)} />}
      <div className={`grid gap-6 ${may ? 'lg:grid-cols-2' : ''}`}>
        <section data-signals>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h3 className="font-semibold text-slate-800">{t('limits.signals.columns.happened')}</h3>
            <Badge tone={LEVEL_TONE[buyer.level]}>{t(`limits.signals.levels.${buyer.level}`)}</Badge>
            {buyer.grade && <BuyerGrade entityId={buyer.entity_id} grade={buyer.grade} size="sm" />}
          </div>
          <ul className="divide-y divide-slate-100">
            {buyer.signals.map((s) => {
              const to = signalPath(s.key, buyer.entity_id)
              const words = (
                <span className="min-w-0">
                  <span className={`block ${s.new ? 'font-medium text-slate-800' : 'text-slate-600'}`}>{text(s)}</span>
                  <span className="block text-caption text-slate-500">
                    {[s.since && formatDate(s.since, locale), !s.new && t('limits.signals.answeredAlready')]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
              )
              return (
                <li key={s.key}>
                  {canAccessPath(roles, to.split('?')[0]) ? (
                    <Link
                      to={to}
                      className="flex items-start justify-between gap-3 rounded-md py-3 hover:text-accent-700 focus-visible:outline-2 focus-visible:outline-accent-500"
                    >
                      {words}
                      <ArrowUpRight aria-hidden className="mt-1 size-4 shrink-0 text-slate-400" />
                    </Link>
                  ) : (
                    <span className="flex py-3">{words}</span>
                  )}
                </li>
              )
            })}
          </ul>
          {last && (
            <div className="mt-4 rounded-lg bg-slate-50 p-4 text-small">
              <p className="font-medium text-slate-800">
                {t('limits.signals.lastAnswer', { outcome: t(`limits.signals.outcomes.${last.outcome}.short`) })}
              </p>
              <p className="mt-1 break-words text-slate-700">{last.note}</p>
              <p className="mt-1 text-caption text-slate-500">
                {[
                  last.by_name,
                  formatMoment(last.at, locale),
                  last.next_on && t('limits.signals.until', { date: formatDate(last.next_on, locale) }),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
          )}
        </section>
        {may && (
          <section className="grid content-start gap-4">
            <ChoiceCards
              label={t('limits.signals.question')}
              columns={1}
              value={outcome}
              onChange={choose}
              options={OUTCOMES.map((key) => ({
                key,
                title: t(`limits.signals.outcomes.${key}.title`),
                description: t(`limits.signals.outcomes.${key}.description`),
                ...LOOK[key],
              }))}
            />
            {outcome === 'watch' && (
              <Field label={t('limits.signals.nextOn')}>
                <DateInput value={nextOn} onChange={setNextOn} />
              </Field>
            )}
            <Field label={t('limits.signals.note')}>
              <Textarea
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={t('limits.signals.notePlaceholder')}
              />
            </Field>
          </section>
        )}
      </div>
    </Modal>
  )
}
