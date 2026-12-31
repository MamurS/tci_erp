/** The moves of a claim, each in its own form: approving shows the figure and
 * what it sets in motion, a refusal offers the grounds the checks found, a
 * request for information offers what is usually asked for. The offered
 * sentences only fill the text the assessor may still change; the database
 * decides whether the move is allowed. */

import { BadgeCheck, Ban, FolderCheck, MessageCircleQuestion, Play, Send, Undo2 } from 'lucide-react'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button, Callout, Field, FieldGroup, Modal, Textarea } from '../../components/ui'
import { formatAmount } from '../../lib/format'
import { useApproveClaim, useChangeClaimStatus } from './api'
import { INFO_REQUESTS, withSentence } from './assessment'
import type { declineGrounds } from './assessment'
import { claimErrorKey } from './errors'
import { isDestructive, requiresReason } from './machine'
import type { ClaimStep } from './machine'
import type { Claim, ClaimDocumentType, IndemnityTrace } from './types'

const ICON: Partial<Record<ClaimStep, ReactNode>> = {
  approve: <BadgeCheck />,
  submitted: <Send />,
  under_assessment: <Play />,
  info_requested: <MessageCircleQuestion />,
  declined: <Ban />,
  withdrawn: <Undo2 />,
  closed: <FolderCheck />,
}

export function ClaimActionModal({
  claim,
  step,
  trace,
  missing,
  grounds,
  onClose,
}: {
  claim: Claim
  step: ClaimStep
  trace: IndemnityTrace | null
  missing: readonly ClaimDocumentType[]
  grounds: ReturnType<typeof declineGrounds>
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.language
  const approve = useApproveClaim()
  const change = useChangeClaimStatus()
  const [comment, setComment] = useState('')
  const [error, setError] = useState<string | null>(null)

  const money = (v: number) => `${formatAmount(Number(v), locale)} ${claim.currency_code}`
  const asking = step === 'info_requested'
  const refusing = step !== 'approve' && requiresReason(step)
  const textMissing = (asking || refusing) && comment.trim() === ''
  const partial = step === 'approve' && trace !== null && !trace.fully_covered

  const label =
    step === 'approve'
      ? trace
        ? t(partial ? 'claims.decide.doPartial' : 'claims.decide.doApprove', { amount: money(trace.payable) })
        : t('claims.actions.approve')
      : asking
        ? t('claims.decide.send')
        : t(`claims.actions.${step}`)
  const description =
    step === 'approve'
      ? t('claims.decide.approveNote')
      : asking
        ? t('claims.decide.infoNote')
        : refusing
          ? t('claims.decide.declineNote')
          : t('claims.transitionHint')

  const sentences = asking
    ? [
        ...missing.map((d) => t('claims.decide.askDocument', { name: t(`claims.documentTypes.${d}`) })),
        ...INFO_REQUESTS.map((k) => t(`claims.decide.ask.${k}`)),
      ]
    : refusing
      ? grounds.map((g) => t(g === 'belowNql' ? 'claims.decide.belowNql' : `claims.reasons.${g}`))
      : []

  async function submit() {
    setError(null)
    try {
      if (step === 'approve') await approve.mutateAsync({ id: claim.id, comment: comment.trim() || null })
      else await change.mutateAsync({ id: claim.id, to: step, comment: comment.trim() || null })
      onClose()
    } catch (e) {
      const key = claimErrorKey(e)
      setError(key ? t(key) : t('common.somethingWentWrong'))
    }
  }

  return (
    <Modal
      beside
      open
      icon={ICON[step]}
      tone={step === 'approve' ? 'success' : step !== 'under_assessment' && isDestructive(step) ? 'danger' : 'default'}
      title={t(`claims.actions.${step}`)}
      description={description}
      unsaved={comment.trim() !== ''}
      onClose={onClose}
      status={
        textMissing ? t(asking ? 'claims.decide.messageMissing' : 'claims.reasonRequiredHint') : undefined
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            variant={step !== 'approve' && isDestructive(step) ? 'danger' : 'primary'}
            disabled={textMissing}
            loading={approve.isPending || change.isPending}
            onClick={() => void submit()}
          >
            {label}
          </Button>
        </>
      }
    >
      {error && <Callout tone="neg" title={error} />}

      {step === 'approve' && trace && (
        <>
          <div className="rounded-xl bg-success-50 px-5 py-4">
            <p className="font-display text-headline leading-tight font-bold tabular-nums text-success-700">
              {money(trace.payable)}
            </p>
            <p className="text-small text-slate-600">
              {t('claims.indemnity.ofClaimed', { amount: money(claim.claimed_amount) })}
            </p>
          </div>
          <FieldGroup label={t('claims.decide.after')}>
            <ul className="list-disc space-y-1 pl-5 text-small text-slate-700">
              {partial && <li>{t('claims.decide.afterPartial', { amount: money(trace.uncovered_amount) })}</li>}
              <li>{t('claims.decide.afterFrozen', { amount: money(trace.payable) })}</li>
              <li>{t('claims.decide.afterClient')}</li>
              <li>{t('claims.decide.afterLimit', { buyer: claim.buyer_name })}</li>
            </ul>
          </FieldGroup>
        </>
      )}

      {refusing && sentences.length === 0 && (
        <p className="text-small text-slate-600">{t('claims.decide.noGrounds')}</p>
      )}
      {sentences.length > 0 && (
        <FieldGroup label={t(asking ? 'claims.decide.whatToAsk' : 'claims.decide.grounds')}>
          <div className="flex min-w-0 flex-wrap gap-2">
            {sentences.map((s) => {
              const added = comment.includes(s)
              return (
                <button
                  key={s}
                  type="button"
                  disabled={added}
                  onClick={() => setComment((c) => withSentence(c, s))}
                  className="min-h-8 max-w-full rounded-full border border-slate-300 bg-white px-3 py-1 text-left text-small font-medium text-slate-700 hover:border-slate-500 disabled:border-accent-200 disabled:bg-accent-50 disabled:text-accent-700"
                >
                  {added ? '✓ ' : '+ '}
                  {s}
                </button>
              )
            })}
          </div>
        </FieldGroup>
      )}

      <Field
        label={t(
          asking ? 'claims.decide.message' : refusing ? 'claims.decide.reason' : 'claims.decide.comment',
        )}
        // An approval's comment is stored as the decision's reason, which the
        // portal prints.
        hint={step === 'approve' ? t('claims.decide.declineNote') : undefined}
      >
        <Textarea rows={asking || refusing ? 5 : 3} value={comment} onChange={(e) => setComment(e.target.value)} />
      </Field>
    </Modal>
  )
}
