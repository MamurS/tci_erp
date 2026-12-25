/**
 * «В работе» — one list of the desk's work, whichever door it came through:
 * a limit request waiting for a buyer's data, a buyer a policyholder or a
 * submission named without a company, a colleague's data request. What holds
 * a decision comes first, then the oldest. The row opens the work itself.
 */

import { useState } from 'react'
import type { ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import { usePageSearch } from '../../components/layout/usePageSearch'
import { searchRows } from '../../lib/pageSearch'
import {
  Badge,
  Card,
  COL,
  labelCol,
  LinkRow,
  Segmented,
  SkeletonRows,
  Table,
  TableSettings,
  Truncate,
  ViewBar,
  WorkStepper,
} from '../../components/ui'
import { EM_DASH, formatAmount, formatMoment } from '../../lib/format'
import { useCountryName } from '../portfolio/useCountryName'
import { useResolveRequestBuyer } from '../requests/api'
import { missingStatements } from '../limits/information'
import type { InformationGap } from '../limits/information'
import { useStaffDirectory } from './api'
import { CompanyDataModal } from './CompanyDataModal'
import { IdentifyModal } from './IdentifyModal'
import { ProposalModal } from './ProposalModal'
import { STATUS_TONE } from './requests'
import { staffName } from './staff'
import { useWork } from './useWork'
import { parseItem } from './worklist'
import type { UnidentifiedBuyer, WorkItem } from './worklist'

type Scope = 'mine' | 'open' | 'closed'

const COLUMNS = [COL.fill, labelCol('dataKind'), COL.fill, COL.moment, COL.person]

export function QueueView() {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const countryName = useCountryName()
  const [params, setParams] = useSearchParams()
  const work = useWork()
  const staff = useStaffDirectory()
  const [scope, setScope] = useState<Scope>('mine')
  // The one search (top bar, lib/pageSearch.ts).
  const { query: search } = usePageSearch('data')

  const waiting = (i: WorkItem) =>
    'colleague' in i.waiting ? staffName(staff.data, i.waiting.colleague) : i.waiting.name || t('data.work.creditDesk')
  const list = scope === 'open' ? work.items : work.mine
  const rows = searchRows(list, search, (i) => [i.company, i.country, t(`data.kinds.${i.kind}`), waiting(i), 'reference' in i.waiting ? i.waiting.reference : null])
  const closed = searchRows(work.closed, search, (r) => [r.request_number, r.requested_name, r.registration_number, t(`data.statuses.${r.status}`)])

  const open = parseItem(params.get('item'))
  const close = () =>
    setParams(
      (p) => {
        p.delete('item')
        return p
      },
      { replace: true },
    )
  const stepper = open && (
    <WorkStepper
      items={work.mine.map((i) => ({ id: i.key, to: i.to, name: i.company }))}
      current={`${open.kind}:${open.id}`}
      label={t('data.work.stepper')}
    />
  )

  const isClosed = scope === 'closed'
  const labels = isClosed
    ? [t('data.fields.company'), t('data.fields.kind'), t('data.fields.requestedBy'), t('data.fields.createdAt'), t('data.fields.status')]
    : [t('data.fields.company'), t('data.fields.kind'), t('data.work.waiting'), t('data.work.since'), t('data.fields.assignedTo')]
  const columns = isClosed ? [COL.fill, labelCol('dataKind'), COL.person, COL.moment, labelCol('dataStatus')] : COLUMNS
  const head = (
    <thead>
      <tr>
        {labels.map((label) => (
          <th key={label}>{label}</th>
        ))}
      </tr>
    </thead>
  )
  const table = isClosed ? 'data-closed' : 'data-queue'
  const empty = isClosed ? !closed.length : !rows.length

  return (
    <div data-tour="data-requests">
      <ViewBar
        hint={t('data.queue.hint')}
        actions={
          <>
            <Segmented
              value={scope}
              onChange={(key) => setScope(key as Scope)}
              ariaLabel={t('data.queue.scope')}
              options={[
                { key: 'mine', label: `${t('data.queue.mine')} · ${work.mine.length}` },
                { key: 'open', label: `${t('data.queue.open')} · ${work.items.length}` },
                { key: 'closed', label: `${t('data.queue.closed')} · ${work.closed.length}` },
              ]}
            />
            <TableSettings table={table} columns={labels} />
          </>
        }
      />

      {work.isLoading ? (
        <Table id={table} yields={[4, 1]} columns={columns}>
          {head}
          <tbody>
            <SkeletonRows columns={columns.length} />
          </tbody>
        </Table>
      ) : empty ? (
        <Card className="px-5 py-4" data-tour-empty>
          <p className="text-body font-semibold text-slate-800">{t(search.trim() ? 'common.noMatches' : `data.queue.empty.${scope}`)}</p>
          <p className="mt-0.5 text-small text-slate-500">{t(search.trim() ? 'common.noMatchesHint' : `data.queue.emptyHints.${scope}`)}</p>
        </Card>
      ) : isClosed ? (
        <Table key={table} id={table} yields={[2, 1]} columns={columns} stickyHead freezeFirst>
          {head}
          <tbody>
            {closed.map((r) => (
              <LinkRow key={r.id} to={`/data/requests/${r.id}`} className="transition-colors hover:bg-slate-50">
                <td>
                  <Truncate text={r.requested_name ?? r.request_number} className="max-w-none font-medium text-slate-800" />
                  <span className="block text-caption text-slate-500 tabular-nums">{r.request_number}</span>
                </td>
                <td className="whitespace-nowrap text-slate-600">{t(`data.kinds.${r.kind}`)}</td>
                <td className="text-slate-600">
                  <Truncate text={staffName(staff.data, r.requested_by)} className="max-w-none" />
                </td>
                <td className="whitespace-nowrap text-slate-500">{formatMoment(r.created_at, locale)}</td>
                <td>
                  <Badge tone={STATUS_TONE[r.status]}>{t(`data.statuses.${r.status}`)}</Badge>
                </td>
              </LinkRow>
            ))}
          </tbody>
        </Table>
      ) : (
        <Table key={table} id={table} yields={[4, 1]} columns={columns} stickyHead freezeFirst>
          {head}
          <tbody>
            {rows.map((i) => (
              <LinkRow key={i.key} to={i.to} className="transition-colors hover:bg-slate-50">
                <td>
                  <Truncate text={i.company} className="max-w-none font-medium text-slate-800" />
                  <span className="block text-caption whitespace-normal text-slate-500">
                    {[i.country && countryName(i.country), ...i.gaps.map((g) => t(`limits.information.gaps.${g}`))].filter(Boolean).join(' · ') ||
                      t('data.work.noCompany')}
                  </span>
                </td>
                <td className="whitespace-nowrap text-slate-600">{t(`data.kinds.${i.kind}`)}</td>
                <td className="text-slate-700">
                  <Truncate text={waiting(i)} className="max-w-none" />
                  {'reference' in i.waiting && (
                    <span className="block text-caption text-slate-500 tabular-nums">
                      {i.kind === 'limit' ? limitText(i.waiting.reference, locale) : i.waiting.reference}
                    </span>
                  )}
                </td>
                <td className="whitespace-nowrap text-slate-500">{i.since ? formatMoment(i.since, locale) : EM_DASH}</td>
                <td className="text-slate-600">
                  {i.assignedTo ? (
                    <Truncate text={staffName(staff.data, i.assignedTo)} className="max-w-none" />
                  ) : (
                    <span className="text-slate-500">{t('data.work.desk')}</span>
                  )}
                </td>
              </LinkRow>
            ))}
          </tbody>
        </Table>
      )}

      {open && <OpenItem key={`${open.kind}:${open.id}`} item={open} work={work} stepper={stepper} onClose={close} />}
    </div>
  )
}

/** «250000 USD» of the work item, printed for the reader. */
function limitText(reference: string, locale: string): string {
  const [amount = '', currency = ''] = reference.split(' ')
  return `${formatAmount(Number(amount), locale)} ${currency}`
}

function OpenItem({
  item,
  work,
  stepper,
  onClose,
}: {
  item: NonNullable<ReturnType<typeof parseItem>>
  work: ReturnType<typeof useWork>
  stepper: ReactNode
  onClose: () => void
}) {
  if (item.kind === 'limit') {
    const limit = work.limits.find((l) => l.request_id === item.id)
    return limit ? (
      <CompanyDataModal
        entityId={limit.buyer_entity_id}
        statements={missingStatements((limit.information_gaps ?? []) as InformationGap[])}
        stepper={stepper}
        onClose={onClose}
      />
    ) : null
  }
  if (item.kind === 'proposal') {
    const proposal = work.proposals.find((p) => p.id === item.id)
    return proposal ? <ProposalModal proposal={proposal} stepper={stepper} onClose={onClose} /> : null
  }
  const buyer = work.buyers.find((b) => b.id === item.id)
  return buyer ? <BuyerModal buyer={buyer} stepper={stepper} onClose={onClose} /> : null
}

function BuyerModal({ buyer, stepper, onClose }: { buyer: UnidentifiedBuyer; stepper: ReactNode; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const resolve = useResolveRequestBuyer(buyer.request_id)
  const submission = buyer.insurance_requests
  return (
    <IdentifyModal
      name={buyer.proposed_name ?? ''}
      country={null}
      stepper={stepper}
      from={t('data.identify.fromSubmission', {
        applicant: submission?.legal_entities?.name ?? EM_DASH,
        number: submission?.request_number ?? EM_DASH,
        amount: `${formatAmount(buyer.requested_amount, i18n.resolvedLanguage ?? 'en')} ${submission?.currency_code ?? ''}`.trim(),
      })}
      onIdentify={(entityId) => resolve.mutateAsync({ buyerRowId: buyer.id, entityId })}
      onClose={onClose}
    />
  )
}
