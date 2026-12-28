/** The case panel beside every tab of a submission: what the year brings, what
 * is ready, and the moves open now — said with the reason when one is not. */

import { CheckCircle2, CircleDashed } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge, Button, Card, SectionTitle } from '../../components/ui'
import { EM_DASH, formatAmount } from '../../lib/format'
import { useRequestOffers } from '../offers/api'
import { statusTone as offerTone } from '../offers/machine'
import { RequestBroker } from '../parties/RequestBroker'
import { draftFromTerms, readTerms, termsColumns } from '../policies/terms/model'
import type { Readiness } from './caseFile'
import { isTerminal, owningRole } from './machine'
import type { TransitionOffer } from './machine'
import type { InsuranceRequestStatus, InsuranceRequestWithRefs, RequestBuyerWithRefs } from './types'

export function RequestCasePanel({
  request,
  buyers,
  ready,
  moves,
  onMove,
  onBind,
  busy,
}: {
  request: InsuranceRequestWithRefs
  buyers: readonly RequestBuyerWithRefs[]
  ready: Readiness
  /** The moves this person's role may make. */
  moves: readonly TransitionOffer[]
  onMove: (to: InsuranceRequestStatus) => void
  /** Set when this person may issue the policy now. */
  onBind: (() => void) | null
  busy: InsuranceRequestStatus | null
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.language
  const { data: offers } = useRequestOffers(request.id)
  const offer = offers?.[0]
  const reading = readTerms(termsColumns(draftFromTerms(request)))
  const ccy = request.currency_code ?? ''
  const money = (v: number | null) => (v === null ? EM_DASH : `${formatAmount(v, locale)} ${ccy}`.trim())
  const requested = buyers.reduce((sum, b) => sum + Number(b.requested_amount), 0)
  const owner = owningRole(request.status)
  const destructive = (to: InsuranceRequestStatus) => to === 'withdrawn' || to === 'declined'
  const forward = moves.filter((m) => !destructive(m.to))
  const back = moves.filter((m) => destructive(m.to))
  const reasons = [...new Set(moves.flatMap((m) => (m.guard ? [m.guard] : [])))]

  return (
    <Card className="p-5" data-request-case>
      <SectionTitle className="mb-3">{t('requests.case.title')}</SectionTitle>
      <p className="text-small text-slate-600">{t('policies.studio.yearPremium')}</p>
      <p
        className={`font-display text-display leading-tight font-bold wrap-anywhere tabular-nums ${reading.premiumBase === null ? 'text-slate-500' : 'text-accent-700'}`}
      >
        {money(reading.premiumBase)}
      </p>
      <dl className="mt-3 flex flex-col text-small">
        {[
          [t('policies.terms.minimumPremium'), money(reading.minimumPremium)],
          [t('policies.terms.maxLiability'), money(reading.liability)],
          [t('requests.case.requested'), money(requested)],
        ].map(([label, value]) => (
          <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-slate-100 py-2 last:border-b-0">
            <dt className="text-slate-500">{label}</dt>
            <dd className="ml-auto font-medium text-slate-800 tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      <ul className="mt-4 flex flex-col gap-3 border-t border-slate-100 pt-4 text-small" data-readiness>
        <Check done={ready.buyers > 0 && ready.resolved === ready.buyers} label={t('requests.case.companies')}>
          {t('requests.case.of', { n: ready.resolved, total: ready.buyers })}
        </Check>
        <Check done={ready.buyers > 0 && ready.decided === ready.buyers} label={t('requests.case.decisions')}>
          {t('requests.case.of', { n: ready.decided, total: ready.buyers })}
        </Check>
        <Check
          done={ready.missing.length === 0}
          label={t('requests.case.terms')}
          note={
            ready.missing.length > 0
              ? t('requests.case.termsMissing', {
                  terms: ready.missing.map((m) => t(`requests.terms.${m}`)).join(', '),
                })
              : undefined
          }
        />
        <Check done={offer?.effective_status === 'accepted'} label={t('requests.case.offer')}>
          {offer ? (
            <Badge tone={offerTone(offer.effective_status)}>{t(`offers.statuses.${offer.effective_status}`)}</Badge>
          ) : (
            t('requests.case.noOffer')
          )}
        </Check>
      </ul>

      <RequestBroker requestId={request.id} open={!isTerminal(request.status)} />

      {!isTerminal(request.status) && (
        <div className="mt-4 flex flex-col gap-2 border-t border-slate-100 pt-4">
          {owner && (
            <p className="mb-1 text-small text-slate-700">
              {t('requests.case.with')} <span className="font-semibold">{t(`roles.${owner}`)}</span>
            </p>
          )}
          {onBind && (
            <Button className="h-auto min-h-10 w-full py-2 text-center !whitespace-normal" onClick={onBind}>
              {t('requests.bind.action')}
            </Button>
          )}
          {forward.map((m, i) => (
            <Move key={m.to} move={m} primary={!onBind && i === 0} busy={busy} onMove={onMove} />
          ))}
          {reasons.map((r) => (
            <p key={r} className="text-caption leading-snug text-warning-700">
              {t(`requests.guards.${r}`)}
            </p>
          ))}
          {back.map((m) => (
            <Move key={m.to} move={m} primary={false} busy={busy} onMove={onMove} />
          ))}
        </div>
      )}
    </Card>
  )
}

function Move({
  move,
  primary,
  busy,
  onMove,
}: {
  move: TransitionOffer
  primary: boolean
  busy: InsuranceRequestStatus | null
  onMove: (to: InsuranceRequestStatus) => void
}) {
  const { t } = useTranslation()
  const ends = move.to === 'withdrawn' || move.to === 'declined'
  return (
    <Button
      className="h-auto min-h-10 w-full py-2 text-center !whitespace-normal"
      variant={ends ? 'dangerOutline' : primary ? 'primary' : 'secondary'}
      disabled={busy !== null || move.guard !== null}
      loading={busy === move.to}
      onClick={() => onMove(move.to)}
    >
      {t(`requests.transitions.${move.to}`)}
    </Button>
  )
}

function Check({ done, label, note, children }: { done: boolean; label: string; note?: string; children?: ReactNode }) {
  const { t } = useTranslation()
  return (
    <li className="flex items-start gap-2">
      {done ? (
        <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success-500" aria-label={t('requests.case.done')} />
      ) : (
        <CircleDashed className="mt-0.5 size-4 shrink-0 text-slate-500" aria-label={t('requests.case.open')} />
      )}
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="text-slate-800">{label}</span>
          {children && <span className="text-slate-600 tabular-nums">{children}</span>}
        </span>
        {note && <span className="block text-caption text-slate-600">{note}</span>}
      </span>
    </li>
  )
}
