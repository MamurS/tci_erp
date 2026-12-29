/** The open claim, expanded: its invoices and what was covered, the documents
 * still needed, what has been paid, and the policyholder's share of anything
 * recovered from the buyer. */

import { MyCollections } from '../collection/portal'
import { ShieldAlert } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  AmountInput,
  Badge,
  Button,
  Callout,
  Card,
  COL,
  DateInput,
  Field,
  Input,
  Modal,
  SectionTitle,
  Select,
  Spinner,
  Table,
} from '../../components/ui'
import { parseAmount } from '../../components/ui/amount'
import { signedDocumentUrl } from '../claims/api'
import { verdictTone } from '../claims/coverage'
import { ACCEPTED_MIME_TYPES, documentRejection } from '../claims/documents'
import { claimErrorKey } from '../claims/errors'
import { CLAIM_DOCUMENT_TYPES } from '../claims/types'
import { EM_DASH, formatAmount, formatMoment, formatDate } from '../../lib/format'
import {
  useClientSaveClaimInvoice,
  useClientUploadClaimDocument,
  useMyClaimDocuments,
  useMyClaimInvoices,
  useMyClaimPayments,
  useMyClaimReadiness,
  useMyRecoveries,
} from './api'
import type { ClientClaim } from './types'

export function PortalClaimDetail({ claim }: { claim: ClientClaim }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.language
  const { data: invoices, isLoading } = useMyClaimInvoices(claim.id)
  const { data: readiness } = useMyClaimReadiness(claim.id)
  const { data: payments } = useMyClaimPayments(claim.id)
  const { data: recoveries } = useMyRecoveries(claim.id)
  const { data: documents } = useMyClaimDocuments(claim.id)
  const [error, setError] = useState<string | null>(null)

  if (isLoading) return <Spinner label={t('common.loading')} />
  const editable = claim.status === 'draft' || claim.status === 'info_requested'

  return (
    <div className="space-y-4">
      {error && <Callout tone="neg" title={error} />}

      {claim.decision_reason && (
        <Callout
          tone={claim.status === 'declined' ? 'neg' : 'info'}
          title={t('portal.claims.decisionTitle')}
        >
          <p>{claim.decision_reason}</p>
          {claim.assessed_at && (
            <p className="mt-1 text-caption whitespace-normal text-slate-500">{formatMoment(claim.assessed_at, locale)}</p>
          )}
        </Callout>
      )}

      {(readiness?.blockers.length ?? 0) > 0 && claim.status === 'draft' && (
        <Callout tone="warn" title={t('portal.claims.blockersTitle')}>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {(readiness?.blockers ?? []).map((b) => (
              <li key={b}>{t(b)}</li>
            ))}
          </ul>
        </Callout>
      )}

      <Card className="p-5">
        <SectionTitle
          className="mb-3"
          actions={editable && <AddInvoice claim={claim} onError={(e) => setError(mapError(e, t))} />}
        >
          {t('portal.claims.invoicesTitle')}
        </SectionTitle>
        {(invoices ?? []).length === 0 ? (
          <p className="text-small text-slate-500">{t('portal.claims.noInvoices')}</p>
        ) : (
          <Table dense columns={[COL.code, COL.date, COL.date, COL.money, COL.money, COL.fill]}>
            <thead>
              <tr>
                <th>{t('portal.claims.fields.invoiceNumber')}</th>
                <th>{t('portal.claims.fields.shipmentDate')}</th>
                <th>{t('portal.claims.fields.dueDate')}</th>
                <th className="num">{t('portal.claims.fields.outstanding')}</th>
                <th className="num">{t('portal.claims.fields.covered')}</th>
                <th>{t('portal.claims.fields.verdict')}</th>
              </tr>
            </thead>
            <tbody>
              {(invoices ?? []).map((i) => (
                <tr key={i.id}>
                  <td className="whitespace-nowrap tabular-nums">{i.invoice_number}</td>
                  <td className="whitespace-nowrap">{formatDate(i.shipment_date, locale)}</td>
                  <td className="whitespace-nowrap">{formatDate(i.due_date, locale)}</td>
                  <td className="num">
                    {formatAmount(Number(i.claimable_amount), locale)} {i.currency_code}
                  </td>
                  <td className="num">
                    {i.effective_covered_amount === null
                      ? EM_DASH
                      : `${formatAmount(Number(i.effective_covered_amount), locale)} ${i.currency_code}`}
                  </td>
                  <td>
                    {i.effective_verdict === null ? (
                      <span className="text-slate-500">{EM_DASH}</span>
                    ) : (
                      <>
                        <Badge tone={verdictTone(i.effective_verdict)}>
                          {t(`claims.verdicts.${i.effective_verdict}`)}
                        </Badge>
                        {(i.system_reasons ?? []).length > 0 && (
                          <p className="mt-1 text-caption text-slate-500">
                            {(i.system_reasons ?? [])
                              .map((r) => t(`claims.reasons.${r}`))
                              .join(' · ')}
                          </p>
                        )}
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Card className="p-5">
        <SectionTitle className="mb-3">{t('portal.claims.documentsTitle')}</SectionTitle>
        <ul className="flex flex-wrap gap-2">
          {(readiness?.required_documents ?? []).map((d) => (
            <li key={d}>
              <Badge tone={(readiness?.missing_documents ?? []).includes(d) ? 'warn' : 'pos'}>
                {t(`claims.documentTypes.${d}`)}
              </Badge>
            </li>
          ))}
        </ul>
        {editable && <UploadDocument claim={claim} onError={(e) => setError(mapError(e, t))} />}
        {(documents ?? []).length > 0 && (
          <ul className="mt-3 space-y-1 text-small">
            {(documents ?? []).map((d) => (
              <li key={d.id}>
                <button
                  type="button"
                  className="text-accent-600 hover:underline"
                  onClick={() =>
                    signedDocumentUrl(d.storage_path, { filename: d.original_filename, contentType: d.content_type })
                      .then((url) => window.open(url, '_blank', 'noopener'))
                      .catch(() => setError(t('claims.errors.documentUnavailable')))
                  }
                >
                  {d.original_filename}
                </button>
                <span className="ml-2 text-slate-500">
                  {t(`claims.documentTypes.${d.document_type}`)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <MyCollections claimId={claim.id} />

      {((payments ?? []).length > 0 || (recoveries ?? []).length > 0) && (
        <Card className="p-5">
          <SectionTitle className="mb-1">{t('portal.claims.moneyTitle')}</SectionTitle>
          {(payments ?? []).map((p) => (
            <p key={p.id} className="mt-2 text-small">
              {t('portal.claims.paidOn', { date: formatDate(p.paid_at, locale) })}{' '}
              <span className="num font-semibold">
                {formatAmount(Number(p.amount), locale)} {p.currency_code}
              </span>
              {p.payee_name && <span className="text-slate-600"> · {t('portal.claims.paidTo', { name: p.payee_name })}</span>}
            </p>
          ))}
          {(recoveries ?? []).length > 0 && (
            <>
              <p className="mt-3 text-small text-slate-600">{t('portal.claims.recoveryHint')}</p>
              {(recoveries ?? []).map((r) => (
                <p key={r.id} className="mt-1 text-small">
                  {t('portal.claims.recoveredOn', { date: formatDate(r.received_at, locale) })}{' '}
                  <span className="num font-semibold">
                    {formatAmount(Number(r.policyholder_share), locale)} {r.currency_code}
                  </span>
                </p>
              ))}
            </>
          )}
        </Card>
      )}
    </div>
  )
}

function mapError(e: unknown, t: (k: string) => string): string {
  const key = claimErrorKey(e)
  return key ? t(key) : t('common.somethingWentWrong')
}

function AddInvoice({ claim, onError }: { claim: ClientClaim; onError: (e: unknown) => void }) {
  const { t } = useTranslation()
  const save = useClientSaveClaimInvoice()
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState({
    invoice_number: '',
    invoice_date: '',
    shipment_date: '',
    due_date: '',
    amount: '',
  })
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }))
  const setDate = (k: 'invoice_date' | 'shipment_date' | 'due_date') => (iso: string) =>
    setForm((f) => ({ ...f, [k]: iso }))

  const ready =
    form.invoice_number.trim() !== '' &&
    form.invoice_date !== '' &&
    form.shipment_date !== '' &&
    form.due_date !== '' &&
    (parseAmount(form.amount) ?? 0) > 0
  const close = () => {
    setOpen(false)
    setForm({ invoice_number: '', invoice_date: '', shipment_date: '', due_date: '', amount: '' })
  }

  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
        {t('portal.claims.actions.addInvoice')}
      </Button>
      <Modal size="form"
        icon={<ShieldAlert />}
        open={open}
        title={t('portal.claims.actions.addInvoice')}
        onClose={close}
        footer={
          <>
            <Button variant="secondary" onClick={close}>
              {t('common.cancel')}
            </Button>
            <Button
              disabled={!ready}
              loading={save.isPending}
              onClick={() =>
                save
                  .mutateAsync({
                    claim_id: claim.id,
                    invoice_number: form.invoice_number.trim(),
                    invoice_date: form.invoice_date,
                    shipment_date: form.shipment_date,
                    due_date: form.due_date,
                    amount: parseAmount(form.amount) ?? 0,
                  })
                  .then(close)
                  .catch(onError)
              }
            >
              {t('portal.claims.actions.addInvoice')}
            </Button>
          </>
        }
      >
        <div className="form-row">
          <Field label={t('portal.claims.fields.invoiceNumber')}>
            <Input value={form.invoice_number} onChange={set('invoice_number')} autoFocus />
          </Field>
          <Field label={t('portal.claims.fields.amount')}>
            <AmountInput
              value={form.amount}
              onChange={(plain) => setForm((f) => ({ ...f, amount: plain }))}
              suffix={claim.currency_code}
            />
          </Field>
          <Field label={t('claims.fields.invoiceDate')}>
            <DateInput value={form.invoice_date} onChange={setDate('invoice_date')} />
          </Field>
          <Field label={t('portal.claims.fields.shipmentDate')}>
            <DateInput value={form.shipment_date} onChange={setDate('shipment_date')} />
          </Field>
          <Field label={t('portal.claims.fields.dueDate')}>
            <DateInput value={form.due_date} onChange={setDate('due_date')} />
          </Field>
        </div>
      </Modal>
    </>
  )
}

function UploadDocument({ claim, onError }: { claim: ClientClaim; onError: (e: unknown) => void }) {
  const { t } = useTranslation()
  const upload = useClientUploadClaimDocument()
  const fileRef = useRef<HTMLInputElement>(null)
  const [type, setType] = useState<string>('invoice')

  return (
    <div className="mt-4 flex flex-wrap items-end gap-3">
      <Field label={t('claims.fields.documentType')}>
        <Select value={type} onChange={(e) => setType(e.target.value)}>
          {CLAIM_DOCUMENT_TYPES.map((d) => (
            <option key={d} value={d}>
              {t(`claims.documentTypes.${d}`)}
            </option>
          ))}
        </Select>
      </Field>
      <input
        ref={fileRef}
        type="file"
        accept={ACCEPTED_MIME_TYPES.join(',')}
        className="text-small"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (!file) return
          const rejection = documentRejection(file)
          if (rejection) {
            onError({
              message:
                rejection === 'tooLarge'
                  ? 'a claim document must be between 1 byte and 20 MiB'
                  : 'this file type is not accepted for claim documents',
            })
            return
          }
          upload
            .mutateAsync({ claim_id: claim.id, file, document_type: type })
            .catch(onError)
            .finally(() => {
              if (fileRef.current) fileRef.current.value = ''
            })
        }}
      />
    </div>
  )
}
