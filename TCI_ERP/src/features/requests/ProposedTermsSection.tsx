/** Proposed policy terms of a submission: read by everyone on staff, worked by
 * commercial underwriting in the shared terms form beside what they mean in
 * money. They become the wording of the policy at bind. */

import { ClipboardList, Pencil } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useAuth } from '../../auth/AuthContext'
import { Button, Card, Modal, SectionTitle } from '../../components/ui'
import { refusalOr } from '../../lib/optimistic'
import { DraftBar } from '../decisions/DraftBar'
import { TermsFields } from '../policies/terms/TermsFields'
import { TermsReading } from '../policies/terms/TermsReading'
import { TermsSummary } from '../policies/terms/TermsSummary'
import { draftFromTerms, fillTerms, termsColumns } from '../policies/terms/model'
import type { TermsDraft } from '../policies/terms/model'
import { validatePolicy } from '../policies/validation'
import { useTariff } from '../tariff/api'
import { TariffReading } from '../tariff/TariffReading'
import { useUpdateProposedTerms } from './api'
import { missingTerms } from './bind'
import { TERMS_AGREED, canEditTerms } from './machine'
import type { InsuranceRequestWithRefs, ProposedTerms } from './types'

export function ProposedTermsSection({ request }: { request: InsuranceRequestWithRefs }) {
  const { t } = useTranslation()
  const { roles } = useAuth()
  const [editing, setEditing] = useState(false)
  const editable = canEditTerms(request.status, roles, missingTerms(request).length > 0)

  return (
    <Card className="p-5" id="terms">
      <SectionTitle
        className="mb-4"
        hint={editable ? undefined : t(TERMS_AGREED.includes(request.status) ? 'requests.termsAgreed' : 'requests.termsReadOnly')}
        actions={
          editable && (
            <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
              <Pencil aria-hidden />
              {t('requests.termsForm.edit')}
            </Button>
          )
        }
      >
        {t('requests.proposedTerms')}
      </SectionTitle>
      <TermsSummary terms={request} basics />
      {editing && <TermsStudio request={request} onClose={() => setEditing(false)} />}
    </Card>
  )
}

function TermsStudio({ request, onClose }: { request: InsuranceRequestWithRefs; onClose: () => void }) {
  const { t } = useTranslation()
  const update = useUpdateProposedTerms(request.id)
  const [start] = useState(() => draftFromTerms(request))
  // What is typed lies over the draft, which fills in only what is empty.
  const [drafted, setDrafted] = useState(true)
  const [typed, setTyped] = useState<Partial<TermsDraft>>({})
  const tariff = useTariff('submission', request.id, { ...(drafted ? fillTerms(start, null) : start), ...typed })
  const filled = fillTerms(start, tariff.data ?? null)
  const draft: TermsDraft = { ...(drafted ? filled : start), ...typed }
  const setDraft = (patch: Partial<TermsDraft>) => setTyped((was) => ({ ...was, ...patch }))
  const hasDraft = JSON.stringify(filled) !== JSON.stringify(start)
  const [error, setError] = useState<string | null>(null)

  const values: ProposedTerms = {
    ...termsColumns(draft),
    product_structure: draft.product_structure || null,
    currency_code: draft.currency_code || null,
    declaration_frequency: draft.declaration_frequency || null,
  }
  // The policy's own checks; a term may still be empty here, so «required»
  // is not an error but the list of what is open.
  const { errors, warnings } = validatePolicy({
    ...termsColumns(draft),
    entity_id: request.entity_id,
    policy_number: '-',
    status: 'draft',
    inception_date: '2000-01-01',
    expiry_date: '2000-12-31',
  })
  const wrong = Object.entries(errors).filter(([, key]) => key !== 'required')
  const missing = missingTerms(values)
  const changed = JSON.stringify(draft) !== JSON.stringify(start)

  const save = async () => {
    setError(null)
    try {
      await update.mutateAsync(values)
      onClose()
    } catch (failure) {
      setError(t(refusalOr(failure, 'common.saveFailed')))
    }
  }

  return (
    <Modal
      beside
      open
      size="studio"
      flush
      icon={<ClipboardList />}
      title={t('requests.termsForm.title', { number: request.request_number })}
      description={request.legal_entities?.name}
      unsaved={Object.keys(typed).length > 0}
      onClose={onClose}
      status={
        error && (
          <span className="font-medium text-danger-700" role="alert">
            {error}
          </span>
        )
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button onClick={() => void save()} loading={update.isPending} disabled={!changed || wrong.length > 0}>
            {t('requests.termsForm.save')}
          </Button>
        </>
      }
    >
      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,calc(24rem*var(--ui-text,1)))] lg:overflow-hidden">
        <div className="scrollbar-thin flex min-w-0 flex-col gap-4 bg-canvas p-4 sm:p-6 lg:min-h-0 lg:overflow-y-auto">
          {hasDraft && (
            <DraftBar
              on={drafted}
              onToggle={() => {
                setDrafted(!drafted)
                setTyped({})
              }}
            >
              {t('decisions.draft.terms')}
            </DraftBar>
          )}
          <TermsFields
            draft={draft}
            onChange={setDraft}
            message={(field) => {
              const key = errors[field === 'max_liability' ? 'max_liability_amount' : field]
              return key && key !== 'required' ? (
                <span className="block text-caption font-medium text-danger-700" role="alert">
                  {t(`policies.validation.${key}`)}
                </span>
              ) : null
            }}
          />
        </div>
        <aside className="scrollbar-thin flex min-w-0 flex-col gap-5 border-t border-slate-200 bg-white p-4 sm:p-6 lg:min-h-0 lg:overflow-y-auto lg:border-t-0 lg:border-l">
          <h3 className="-mb-1 text-lead font-semibold text-slate-800">{t('policies.studio.reading')}</h3>
          <TermsReading
            draft={draft}
            warnings={Object.values(warnings).filter((w) => w !== 'minPremiumAboveExpected').map((w) => t(`policies.validation.${w}`))}
            missing={missing.map((m) => t(`requests.terms.${m}`))}
          />
          <TariffReading scope="submission" id={request.id} draft={draft} onChange={setDraft} />
        </aside>
      </div>
    </Modal>
  )
}
