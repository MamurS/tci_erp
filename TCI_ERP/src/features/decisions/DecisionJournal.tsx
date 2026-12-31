/** «Решения» of the company card: every rating, limit and ADT decided on it,
 * with the words of those who decided (journal.ts). */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { useAuth } from '../../auth/AuthContext'
import { Badge, Callout, Card, EmptyState, GradeBadge, Segmented, Skeleton } from '../../components/ui'
import { todayIso } from '../../components/ui/dateEntry'
import { EM_DASH, formatAmount, formatDate, formatMoment } from '../../lib/format'
import { useStaffDirectory } from '../data/api'
import { useAssessments } from '../entities/rating/assessmentsApi'
import { proposalTone } from '../entities/rating/proposals'
import { useRatingProposals } from '../entities/rating/proposalsApi'
import { adtStatusTone, canSeeAdt } from '../limits/adt'
import { useBuyerAdtState } from '../limits/adtApi'
import { useBuyerDecisions } from '../limits/api'
import { DecisionMark } from '../limits/DecisionMark'
import { outcomeTone } from '../limits/machine'
import { journal, JOURNAL_KINDS } from './journal'
import type { JournalEntry, JournalKind, JournalLimit } from './journal'

const SHOWN = 20

export function DecisionJournal({ entityId }: { entityId: string }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const { roles } = useAuth()
  // Proposals and ADTs are the credit desk's to read (0073, 0061).
  const desk = canSeeAdt(roles)
  const assessments = useAssessments(entityId)
  const limits = useBuyerDecisions(entityId)
  const proposals = useRatingProposals(entityId, desk)
  const adts = useBuyerAdtState(entityId, desk)
  const staff = useStaffDirectory()
  const [kind, setKind] = useState<'all' | JournalKind>('all')
  const [more, setMore] = useState(false)

  const queries = [assessments, limits, ...(desk ? [proposals, adts] : [])]
  if (queries.some((q) => q.isLoading)) return <Skeleton className="h-64" />
  if (queries.some((q) => q.isError)) return <Callout tone="neg" title={t('common.loadFailed')} />

  const all = journal({
    assessments: assessments.data ?? [],
    proposals: proposals.data?.history ?? [],
    limits: (limits.data ?? []) as unknown as JournalLimit[],
    adts: adts.data?.history ?? [],
    today: todayIso(),
  })
  if (all.length === 0) return <EmptyState title={t('decisions.journal.empty')} hint={t('decisions.journal.emptyHint')} />

  const rows = kind === 'all' ? all : all.filter((e) => e.kind === kind)
  const shown = more ? rows : rows.slice(0, SHOWN)
  const marks = new Map((limits.data ?? []).map((d) => [`limit-${d.id}`, d.system_reason_key]))
  const nameOf = (who: { userId?: string | null; name?: string | null; system?: boolean }) =>
    who.system
      ? t('decisions.journal.system')
      : (who.name ?? (who.userId ? staff.data?.get(who.userId)?.full_name : null) ?? EM_DASH)

  return (
    <div className="flex flex-col gap-4" data-decision-journal>
      <div className="self-start">
      <Segmented
        value={kind}
        onChange={(key) => setKind(key as 'all' | JournalKind)}
        options={[
          { key: 'all', label: `${t('decisions.journal.all')} · ${all.length}` },
          ...JOURNAL_KINDS.filter((k) => all.some((e) => e.kind === k)).map((k) => ({
            key: k,
            label: `${t(`decisions.journal.kinds.${k}`)} · ${all.filter((e) => e.kind === k).length}`,
          })),
        ]}
      />
      </div>
      <Card className="divide-y divide-slate-100 overflow-hidden">
        {shown.map((e) => (
          <article key={e.id} className="flex min-w-0 flex-col gap-2 p-5">
            <header className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-small">
              <span className="font-semibold text-slate-800">{t(`decisions.journal.one.${e.kind}`)}</span>
              <Outcome entry={e} locale={locale} />
              {e.current && <Badge tone="pos">{t('decisions.journal.current')}</Badge>}
              <DecisionMark reasonKey={marks.get(e.id)} />
              <span className="ml-auto text-slate-500">
                {nameOf(e.by)} · {formatMoment(e.at, locale)}
              </span>
            </header>
            {e.kind === 'limit' && (e.policy || e.conditions.length > 0) && (
              <p className="text-small text-slate-600">
                {e.policy && (
                  <Link to={`/limits/${e.requestId}`} className="font-medium text-accent-700 hover:underline">
                    {e.policy}
                  </Link>
                )}
                {e.validUntil && ` · ${t('limits.validUntil', { date: formatDate(e.validUntil, locale) })}`}
                {e.conditions.length > 0 && ` · ${t('limits.fields.conditions')}: ${e.conditions.join('; ')}`}
              </p>
            )}
            {e.remarks.map((r, i) => (
              <blockquote key={i} className="border-l-2 border-slate-200 pl-3 text-small whitespace-pre-line text-slate-700">
                {e.remarks.length > 1 && <span className="block text-caption text-slate-500">{nameOf(r)}</span>}
                {r.text}
              </blockquote>
            ))}
          </article>
        ))}
      </Card>
      {rows.length > shown.length && (
        <button type="button" onClick={() => setMore(true)} className="min-h-8 self-start text-small font-medium text-accent-700 hover:underline">
          {t('decisions.journal.more', { count: rows.length - shown.length })}
        </button>
      )}
    </div>
  )
}

function Outcome({ entry: e, locale }: { entry: JournalEntry; locale: string }) {
  const { t } = useTranslation()
  if (e.kind === 'rating')
    return (
      <>
        <GradeBadge grade={e.grade} number={e.number} />
        {e.how === 'engine' || e.how === 'confirmed' || e.how === 'manual' ? (
          <span className="text-slate-600">{t(`decisions.journal.how.${e.how}`)}</span>
        ) : (
          <Badge tone={proposalTone(e.how)}>{t(`rating.proposals.statuses.${e.how}`)}</Badge>
        )}
      </>
    )
  if (e.kind === 'limit')
    return (
      <>
        <Badge tone={outcomeTone(e.outcome)}>{t(`limits.outcomes.${e.outcome}`)}</Badge>
        {e.amount !== null && (
          <span className="num font-semibold text-slate-800">
            {formatAmount(e.amount, locale, 0)} {e.currency}
          </span>
        )}
        {e.stage === 'commercial' && <span className="text-slate-600">{t('decisions.journal.commercial')}</span>}
      </>
    )
  return (
    <>
      <Badge tone={adtStatusTone(e.status)}>{t(`limits.adt.statuses.${e.status}`)}</Badge>
      <span className="num font-semibold text-slate-800">
        {formatAmount(e.amount, locale, 0)} {e.currency}
      </span>
      <span className="text-slate-600">{t('limits.adt.usedOf', { used: e.used, total: e.total })}</span>
    </>
  )
}
