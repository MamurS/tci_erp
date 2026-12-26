/** Who owes premium: the book by age, then one row per policyholder and
 * currency; a row opens their bills and the contacts with them. */

import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'

import { useAuth } from '../../auth/AuthContext'
import { usePageSearch } from '../../components/layout/usePageSearch'
import {
  Badge,
  Button,
  COL,
  Card,
  EmptyState,
  LinkButton,
  LinkRow,
  QuickView,
  SkeletonRows,
  Table,
  Truncate,
  ViewBar,
} from '../../components/ui'
import { todayIso } from '../../components/ui/dateEntry'
import { EM_DASH, formatAmount, formatCompact, formatDate } from '../../lib/format'
import { searchRows } from '../../lib/pageSearch'
import { useBills, useFollowups, useToReturn } from './api'
import { DebtorDetails } from './DebtorDetails'
import { FollowupDialog, RefundDialog } from './dialogs'
import {
  BUCKETS,
  BUCKET_FILL,
  agesInUzs,
  debtorsOf,
  latestFollowups,
  mayBill,
  mayContact,
  promiseBroken,
} from './model'
import type { Bucket, Debtor, ToReturn } from './model'
import { AgeBar } from './parts'

const COLUMNS = [COL.fill, COL.money, COL.money, COL.review]

export function DebtorsView() {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const { roles } = useAuth()
  const [params, setParams] = useSearchParams()
  const { data: bills, isLoading } = useBills()
  const { data: followups } = useFollowups()
  const { data: toReturn } = useToReturn()
  const { query } = usePageSearch('premium')
  const [bucket, setBucket] = useState<Bucket | null>(null)
  const [refunding, setRefunding] = useState<ToReturn | null>(null)
  const [contacting, setContacting] = useState<Debtor | null>(null)
  const today = todayIso()

  const all = useMemo(() => debtorsOf(bills ?? []), [bills])
  const latest = useMemo(() => latestFollowups(followups ?? []), [followups])
  const book = useMemo(() => agesInUzs(bills ?? []), [bills])
  const rows = useMemo(
    () =>
      searchRows(
        bucket ? all.filter((d) => d.ages[bucket] > 0) : all,
        query,
        (d: Debtor) => [d.entity_name, d.currency_code, ...d.policies],
      ),
    [all, bucket, query],
  )
  // ?open=<policyholder> (the Agenda's link) or <policyholder>/<currency>.
  const open = params.get('open')
  const shown = open ? all.find((d) => d.key === open || d.entity_id === open) : undefined
  const show = (key: string | null) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (key) next.set('open', key)
        else next.delete('open')
        return next
      },
      { replace: true },
    )
  const searching = query.trim() !== '' || bucket !== null

  return (
    <div>
      <ViewBar hint={t('receivables.debtors.hint')} />
      {!!toReturn?.length && (
        <Card className="mb-6 p-5" data-to-return>
          <h2 className="text-title font-semibold text-slate-800">
            {t('receivables.toReturn.title')}
          </h2>
          <p className="text-small text-slate-600">{t('receivables.toReturn.hint')}</p>
          <ul className="mt-3 divide-y divide-slate-100">
            {toReturn.map((r) => (
              <li
                key={r.policy_id}
                className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3"
              >
                <span className="min-w-0">
                  <span className="block font-medium text-slate-800">{r.entity_name}</span>
                  <span className="block text-caption text-slate-600">
                    {r.policy_number} · {t(`policies.statuses.${r.policy_status}`)}
                  </span>
                </span>
                <span className="flex flex-wrap items-center gap-4">
                  <span className="font-semibold tabular-nums">
                    {formatAmount(r.credit, locale, 2)} {r.currency_code}
                  </span>
                  {mayBill(roles) && (
                    <Button variant="secondary" onClick={() => setRefunding(r)}>
                      {t('receivables.refund.open')}
                    </Button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {all.length > 0 && (
        <Card className="mb-6 p-5">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
            <h2 className="text-title font-semibold text-slate-800">
              {t('receivables.debtors.byAge')}
            </h2>
            <p className="text-small text-slate-600">
              {book.missingRates > 0
                ? t('receivables.missingRates', { count: book.missingRates })
                : t('receivables.debtors.pressAge')}
            </p>
          </div>
          <AgeBar ages={book.ages} currency="UZS" />
          <div
            role="group"
            aria-label={t('receivables.debtors.byAge')}
            className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5"
          >
            {BUCKETS.map((b) => (
              <button
                key={b}
                type="button"
                aria-pressed={bucket === b}
                disabled={book.ages[b] === 0}
                onClick={() => setBucket(bucket === b ? null : b)}
                className="flex min-w-0 flex-col items-start gap-1 rounded-lg px-3 py-2 text-start transition-colors enabled:hover:bg-slate-50 aria-pressed:bg-accent-50 focus-visible:outline-2 focus-visible:outline-accent-500"
              >
                <span className="flex items-center gap-2 text-small text-slate-600">
                  <span aria-hidden className={`size-2.5 rounded-full ${BUCKET_FILL[b]}`} />
                  {t(`receivables.buckets.${b}`)}
                </span>
                <span
                  className="text-lead font-semibold text-slate-800 tabular-nums"
                  title={`${formatAmount(book.ages[b], locale)} UZS`}
                >
                  {book.ages[b] === 0 ? EM_DASH : `${formatCompact(book.ages[b], locale)} UZS`}
                </span>
              </button>
            ))}
          </div>
        </Card>
      )}

      {!isLoading && !rows.length ? (
        <Card className="p-6">
          <EmptyState
            pictogram={searching ? 'search' : undefined}
            title={t(searching ? 'common.noMatches' : 'receivables.debtors.empty')}
            hint={t(searching ? 'common.noMatchesHint' : 'receivables.debtors.emptyHint')}
          />
        </Card>
      ) : (
        <Table id="premium-debtors" columns={COLUMNS} stickyHead freezeFirst>
          <thead>
            <tr>
              <th>{t('policies.fields.policyholder')}</th>
              <th className="num">{t('receivables.columns.outstanding')}</th>
              <th className="num">{t('receivables.columns.overdue')}</th>
              <th>{t('receivables.columns.promise')}</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <SkeletonRows columns={COLUMNS.length} />
            ) : (
              rows.map((d) => {
                const last = latest.get(d.entity_id)
                const broken = promiseBroken(last, d.overdue, today)
                return (
                  <LinkRow
                    key={d.key}
                    to={`/premium?open=${encodeURIComponent(d.key)}`}
                    className="transition-colors hover:bg-slate-50"
                  >
                    <td>
                      <Truncate text={d.entity_name} className="max-w-none font-medium" />
                      <span className="block text-caption text-slate-500">
                        {d.policies.length === 1
                          ? d.policies[0]
                          : t('receivables.debtors.policies', { count: d.policies.length })}
                      </span>
                    </td>
                    <td className="num">
                      {formatAmount(d.outstanding, locale)} {d.currency_code}
                    </td>
                    <td className={`num ${d.overdue > 0 ? 'font-semibold text-neg-600' : ''}`}>
                      {d.overdue > 0
                        ? `${formatAmount(d.overdue, locale)} ${d.currency_code}`
                        : EM_DASH}
                      {d.oldestDays > 0 && (
                        <span className="block text-caption font-normal">
                          {t('receivables.days', { count: d.oldestDays })}
                        </span>
                      )}
                    </td>
                    <td>
                      {!last ? (
                        <span className="text-slate-500">{EM_DASH}</span>
                      ) : last.promised_on ? (
                        <>
                          <span className="block">{formatDate(last.promised_on, locale)}</span>
                          {broken && (
                            <Badge tone="neg">{t('receivables.followup.broken')}</Badge>
                          )}
                        </>
                      ) : (
                        <span className="text-slate-600">
                          {t(`receivables.channels.${last.channel}`)}{' '}
                          {formatDate(last.contacted_on, locale)}
                        </span>
                      )}
                    </td>
                  </LinkRow>
                )
              })
            )}
          </tbody>
        </Table>
      )}

      <QuickView
        shown={shown?.key ?? null}
        ids={rows.map((d) => d.key)}
        onShow={show}
        title={shown?.entity_name ?? ''}
        meta={shown && `${shown.currency_code} · ${shown.policies.join(', ')}`}
        footer={
          shown && (
            <>
              <LinkButton
                variant="secondary"
                to={`/premium?view=statements&entity=${shown.entity_id}&currency=${shown.currency_code}`}
              >
                {t('receivables.views.statements')}
              </LinkButton>
              {mayContact(roles) && (
                <Button onClick={() => setContacting(shown)}>
                  {t('receivables.followup.open')}
                </Button>
              )}
            </>
          )
        }
      >
        {shown && (
          <DebtorDetails
            debtor={shown}
            followups={(followups ?? []).filter((f) => f.entity_id === shown.entity_id)}
            today={today}
          />
        )}
      </QuickView>
      {contacting && (
        <FollowupDialog
          entityId={contacting.entity_id}
          name={contacting.entity_name}
          onClose={() => setContacting(null)}
        />
      )}
      {refunding && <RefundDialog row={refunding} onClose={() => setRefunding(null)} />}
    </div>
  )
}
