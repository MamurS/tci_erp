/** The calculations kept for reporting days, and how well each has held. */

import { CalendarCheck2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'

import { useAuth } from '../../auth/AuthContext'
import { Badge, Button, COL, Card, EmptyState, LinkRow, SkeletonRows, Table, ViewBar } from '../../components/ui'
import { formatAmount, formatDate } from '../../lib/format'
import { useRunOff, useValuations } from './api'
import { FixModal } from './FixModal'
import { mayFixReserves, totalOf } from './model'

const COLUMNS = [COL.date, COL.fill, COL.amount, COL.amount, COL.amount]

export function ValuationsView() {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const navigate = useNavigate()
  const { actingRole } = useAuth()
  const { data, isLoading } = useValuations()
  const { data: runOff } = useRunOff()
  const [fixing, setFixing] = useState(false)
  const money = (v: number) => formatAmount(v, locale, 0)
  const fix = mayFixReserves(actingRole) && (
    <Button onClick={() => setFixing(true)}>
      <CalendarCheck2 />
      {t('reserves.actions.fix')}
    </Button>
  )
  return (
    <div>
      <ViewBar hint={t('reserves.valuations.hint')} actions={data?.length ? fix : undefined} />
      {!isLoading && !data?.length ? (
        <Card className="p-6">
          <EmptyState
            title={t('reserves.valuations.empty')}
            hint={t('reserves.valuations.emptyHint')}
            action={fix || undefined}
          />
        </Card>
      ) : (
        <Table id="reserve-valuations" columns={COLUMNS} yields={[3]} stickyHead freezeFirst>
          <thead>
            <tr>
              <th>{t('reserves.columns.asOf')}</th>
              <th>{t('reserves.columns.valuation')}</th>
              <th className="num">{t('reserves.figures.statutory')}</th>
              <th className="num">{t('reserves.figures.estimate')}</th>
              <th className="num">{t('reserves.columns.runOff')}</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <SkeletonRows columns={COLUMNS.length} />
            ) : (
              data?.map((v) => {
                const run = runOff?.find((r) => r.valuation_id === v.id)
                return (
                  <LinkRow key={v.id} to={`/reserves/${v.id}`} className="transition-colors hover:bg-slate-50">
                    <td className="font-medium text-slate-800">{formatDate(v.as_of, locale)}</td>
                    <td className="whitespace-normal">
                      <span className="flex flex-wrap items-center gap-2 text-slate-800">
                        {v.valuation_number}
                        {v.cancelled_at && <Badge tone="neutral">{t('reserves.valuations.cancelled')}</Badge>}
                      </span>
                      {(v.note || v.created_by_name) && (
                        <span className="block text-caption text-slate-500">
                          {[v.created_by_name, v.note].filter(Boolean).join(' · ')}
                        </span>
                      )}
                    </td>
                    <td className="num">{money(totalOf(v.components, 'statutory').net)}</td>
                    <td className="num">{money(totalOf(v.components, 'estimate').net)}</td>
                    <td className="num">
                      {run ? (
                        <>
                          <span className={run.result < 0 ? 'text-danger-700' : 'text-slate-800'}>
                            {money(Math.abs(run.result))}
                          </span>
                          <span className="block text-caption whitespace-normal text-slate-500">
                            {t(`reserves.runOff.${run.result < 0 ? 'short' : 'enough'}`)}
                          </span>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                  </LinkRow>
                )
              })
            )}
          </tbody>
        </Table>
      )}
      {fixing && <FixModal onClose={() => setFixing(false)} onFixed={(id) => void navigate(`/reserves/${id}`)} />}
    </div>
  )
}
