/** A policy's endorsements in the portal: the change waiting for the
 * policyholder's answer first, then what was agreed. */

import { Ban } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge, Button, Callout, Card, Field, Modal, SectionTitle, Textarea } from '../../components/ui'
import { formatDate } from '../../lib/format'
import { refusalOr } from '../../lib/optimistic'
import { useAnswerEndorsement, useMyEndorsements } from '../policies/endorsements/api'
import { ChangesTable } from '../policies/endorsements/ChangesTable'
import { PERIOD_TERMS, endorsementTone, firstPeriodUnder } from '../policies/endorsements/model'
import type { ClientEndorsement, EndorsableTerm } from '../policies/endorsements/model'
import type { DeclarationFrequency } from '../policies/types'

export function PortalEndorsements({
  policyId,
  frequency,
  waiting,
  className = '',
}: {
  policyId: string
  frequency: DeclarationFrequency | null
  /** The change to answer (above the terms), or the ones already answered. */
  waiting: boolean
  className?: string
}) {
  const { t, i18n } = useTranslation()
  const { data } = useMyEndorsements()
  const [answer, setAnswer] = useState<{ endorsement: ClientEndorsement; accept: boolean } | null>(null)
  // A proposal the insurer took back is not the policyholder's to read.
  const list = (data ?? []).filter((e) => e.policy_id === policyId && e.status !== 'withdrawn' && (e.status === 'proposed') === waiting)
  if (list.length === 0) return null
  const day = (value: string) => formatDate(value, i18n.language)
  return (
    <div className={`flex flex-col gap-4 ${className}`}>
      {list.map((e) => {
        const from = e.in_force_from ?? e.effective_date
        const byPeriod = (Object.keys(e.changes) as EndorsableTerm[]).some((k) => PERIOD_TERMS.includes(k))
        return (
          <Card key={e.id} className="p-5" data-endorsement={e.status}>
            <SectionTitle
              className="mb-2"
              actions={<Badge tone={endorsementTone(e.status)}>{t(`portal.endorsements.statuses.${e.status}`)}</Badge>}
            >
              {t('policies.endorsements.title', { number: e.endorsement_number })}
            </SectionTitle>
            <p className="mb-3 text-small text-slate-600">
              {e.status === 'proposed'
                ? t('portal.endorsements.waiting', { date: day(e.effective_date) })
                : e.status === 'agreed'
                  ? t('portal.endorsements.holds', { date: day(from) })
                  : t('portal.endorsements.declined')}
            </p>
            <ChangesTable changes={e.changes} currency={e.currency_code} t={t} locale={i18n.language} />
            <p className="mt-3 text-small text-slate-700">
              <span className="text-slate-500">{t('policies.endorsements.reason')}: </span>
              {e.reason}
            </p>
            {byPeriod && e.status !== 'declined' && frequency && (
              <p className="mt-2 text-small text-slate-600">
                {t('policies.endorsements.periodHint', { date: day(firstPeriodUnder(from, frequency)) })}
              </p>
            )}
            {e.status === 'proposed' && (
              <div className="mt-4 flex flex-wrap gap-2">
                <Button onClick={() => setAnswer({ endorsement: e, accept: true })}>{t('portal.endorsements.accept')}</Button>
                <Button variant="secondary" onClick={() => setAnswer({ endorsement: e, accept: false })}>
                  {t('portal.endorsements.decline')}
                </Button>
              </div>
            )}
          </Card>
        )
      })}
      {answer && <AnswerModal {...answer} onClose={() => setAnswer(null)} />}
    </div>
  )
}

function AnswerModal({
  endorsement,
  accept,
  onClose,
}: {
  endorsement: ClientEndorsement
  accept: boolean
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const send = useAnswerEndorsement()
  const [comment, setComment] = useState('')
  const [error, setError] = useState<string | null>(null)
  const submit = async () => {
    setError(null)
    try {
      await send.mutateAsync({ id: endorsement.id, accept, comment })
      onClose()
    } catch (failure) {
      setError(refusalOr(failure, 'common.saveFailed'))
    }
  }
  const label = t(accept ? 'portal.endorsements.accept' : 'portal.endorsements.decline')
  return (
    <Modal
      icon={<Ban />}
      open
      onClose={onClose}
      title={t(accept ? 'portal.endorsements.acceptTitle' : 'portal.endorsements.declineTitle', {
        number: endorsement.endorsement_number,
      })}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button onClick={() => void submit()} loading={send.isPending} disabled={!accept && !comment.trim()}>
            {label}
          </Button>
        </>
      }
    >
      {accept ? (
        <>
          <ChangesTable changes={endorsement.changes} currency={endorsement.currency_code} t={t} locale={i18n.language} />
          <Callout
            tone="info"
            title={t('portal.endorsements.acceptHint', { date: formatDate(endorsement.effective_date, i18n.language) })}
          />
        </>
      ) : (
        <Field label={t('portal.endorsements.declineReason')}>
          <Textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={3} />
        </Field>
      )}
      {error && (
        <p className="text-small text-neg-500" role="alert">
          {t(error)}
        </p>
      )}
    </Modal>
  )
}
