/** «Разрешения на выплату» (0148): payments to policyholders under sanctions,
 * what each director said, and the way to answer. */

import { CircleCheck, CircleDashed, CircleX } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'

import { useAuth } from '../../auth/AuthContext'
import { usePageSearch } from '../../components/layout/usePageSearch'
import { Badge, Button, Callout, Card, ConfirmDialog, EmptyState, SectionPage, Spinner } from '../../components/ui'
import type { BadgeTone } from '../../components/ui/badgeStyles'
import { formatAmount, formatDate, formatMoment } from '../../lib/format'
import { searchRows } from '../../lib/pageSearch'
import { useDeepLinkFocus } from '../../lib/useDeepLinkFocus'
import { useCancelPermit, usePermits } from './api'
import { AnswerPermitDialog } from './dialogs'
import { PERMIT_ROLES, answerAs, isOpenPermit, mayCancel, openFirst } from './model'
import type { Permit, PermitStatus } from './model'

const TONE: Record<PermitStatus, BadgeTone> = {
  requested: 'warn',
  approved: 'pos',
  refused: 'neg',
  cancelled: 'neutral',
  used: 'neutral',
}
const VIEWS = ['open', 'closed'] as const

export function PermitsPage() {
  const { t } = useTranslation()
  const { roles, session } = useAuth()
  const [params, setParams] = useSearchParams()
  const item = params.get('item')
  const { data, isError } = usePermits()
  const { query } = usePageSearch('permits')
  const linked = data?.find((p) => p.id === item)
  const view = params.get('view') === 'closed' || (linked && !isOpenPermit(linked)) ? 'closed' : 'open'
  useDeepLinkFocus(item ? `permit-${item}` : null)

  const all = data ?? []
  const rows = searchRows(
    view === 'open' ? openFirst(all, roles, session?.user.id ?? null) : all.filter((p) => !isOpenPermit(p)),
    query,
    (p: Permit) => [p.entity_name, p.claim_number, p.policy_number, p.amount, p.currency_code, t(`permits.status.${p.status}`)],
  )
  return (
    <SectionPage
      title={t('permits.title')}
      subtitle={t('permits.subtitle')}
      tabs={VIEWS.map((key) => ({ key, label: t(`permits.views.${key}`) }))}
      active={view}
      onChange={(key) => setParams({ view: key }, { replace: true })}
    >
      {isError ? (
        <Callout tone="neg" title={t('common.loadFailed')} />
      ) : !data ? (
        <Spinner label={t('common.loading')} />
      ) : !rows.length ? (
        <Card className="p-6">
          <EmptyState
            pictogram={query.trim() ? 'search' : undefined}
            title={t(query.trim() ? 'common.noMatches' : `permits.empty.${view}`)}
            hint={t(query.trim() ? 'common.noMatchesHint' : 'permits.empty.hint')}
          />
        </Card>
      ) : (
        <div className="flex flex-col gap-4" data-tour="permits-list">
          {rows.map((p) => (
            <PermitCard key={p.id} permit={p} />
          ))}
        </div>
      )}
    </SectionPage>
  )
}

function PermitCard({ permit: p }: { permit: Permit }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.language
  const { roles, session } = useAuth()
  const cancel = useCancelPermit()
  const [answering, setAnswering] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const mine = answerAs(p, roles, session?.user.id ?? null)
  return (
    <Card id={`permit-${p.id}`} className="scroll-mt-20 p-5" data-permit={p.status}>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <Link className="text-heading text-accent-600 hover:underline font-semibold wrap-anywhere" to={`/entities/${p.entity_id}`}>
            {p.entity_name}
          </Link>
          <p className="text-small text-slate-600">
            {t(`permits.kind.${p.kind}`)} ·{' '}
            <Link className="text-accent-600 hover:underline" to={p.claim_id ? `/claims/${p.claim_id}` : `/policies/${p.policy_id}`}>
              {p.claim_number ?? p.policy_number}
            </Link>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-title font-semibold tabular-nums">
            {formatAmount(p.amount, locale, 2)} {p.currency_code}
          </span>
          <Badge tone={TONE[p.status]}>{t(`permits.status.${p.status}`)}</Badge>
        </div>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-3">
        <div className="min-w-0 text-small">
          <p className="text-caption text-slate-500">{t('permits.whyAsked')}</p>
          <p className="whitespace-pre-line text-slate-800 wrap-anywhere">{p.reason}</p>
          <p className="mt-1 text-caption text-slate-500">
            {[p.requester, formatMoment(p.requested_at, locale)].filter(Boolean).join(' · ')}
          </p>
          {p.flags.map((f) => (
            <p key={`${f.regime}${f.source}${f.effective_from}`} className="mt-2 text-danger-700 wrap-anywhere">
              {t(`permits.block.${f.scope}`, { source: f.source, date: formatDate(f.effective_from, locale) })}
            </p>
          ))}
        </div>
        {PERMIT_ROLES.map((role) => {
          const a = p.answers.find((x) => x.role === role)
          const Icon = !a ? CircleDashed : a.allowed ? CircleCheck : CircleX
          return (
            <div key={role} className="min-w-0 rounded-xl bg-slate-50 p-4 text-small">
              <p className="font-medium text-slate-800">{t(`roles.${role}`)}</p>
              <p className={`mt-1 flex items-center gap-2 ${!a ? 'text-slate-600' : a.allowed ? 'text-success-700' : 'text-danger-700'}`}>
                <Icon className="size-4 shrink-0" aria-hidden />
                {t(!a ? (p.status === 'requested' ? 'permits.waits' : 'permits.notAsked') : a.allowed ? 'permits.allowed' : 'permits.refused')}
              </p>
              {a && (
                <>
                  <p className="mt-2 whitespace-pre-line text-slate-800 wrap-anywhere">{a.reason}</p>
                  <p className="mt-1 text-caption text-slate-500">
                    {[a.person, formatMoment(a.answered_at, locale)].filter(Boolean).join(' · ')}
                  </p>
                </>
              )}
            </div>
          )
        })}
      </div>

      {(mine || mayCancel(p, roles)) && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {mine && 'role' in mine && <Button onClick={() => setAnswering(true)}>{t('permits.answer.open')}</Button>}
          {mine && 'blocked' in mine && <p className="text-small text-slate-600">{t(`permits.blocked.${mine.blocked}`)}</p>}
          {mayCancel(p, roles) && (
            <Button variant="secondary" onClick={() => setCancelling(true)}>
              {t('permits.cancel.open')}
            </Button>
          )}
        </div>
      )}
      {answering && <AnswerPermitDialog permit={p} onClose={() => setAnswering(false)} />}
      <ConfirmDialog
        open={cancelling}
        title={t('permits.cancel.title')}
        message={t('permits.cancel.text')}
        confirmLabel={t('permits.cancel.open')}
        pending={cancel.isPending}
        onConfirm={() => void cancel.mutateAsync(p.id).finally(() => setCancelling(false))}
        onCancel={() => setCancelling(false)}
      />
    </Card>
  )
}
