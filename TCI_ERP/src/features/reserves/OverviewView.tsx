/** The reserve today, component by component, on the basis chosen. */

import { CalendarCheck2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router-dom'

import { useAuth } from '../../auth/AuthContext'
import { Button, Callout, Card, EmptyState, Segmented, Spinner, ViewBar } from '../../components/ui'
import { todayIso } from '../../components/ui/dateEntry'
import { formatDate } from '../../lib/format'
import { useReservePosition, useValuations } from './api'
import { ComponentsTable } from './ComponentsTable'
import { FixModal } from './FixModal'
import { BASES, mayFixReserves, parseBasis, sumLines } from './model'

export function OverviewView() {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const navigate = useNavigate()
  const { actingRole } = useAuth()
  const [params, setParams] = useSearchParams()
  const basis = parseBasis(params.get('basis'))
  const { data, isLoading, isError } = useReservePosition(todayIso())
  const { data: valuations } = useValuations()
  const { components, missingRates } = useMemo(() => sumLines(data ?? []), [data])
  const last = valuations?.find((v) => v.cancelled_at === null)
  const [fixing, setFixing] = useState(false)

  if (isLoading) return <Spinner label={t('common.loading')} />
  if (isError) return <Callout tone="neg" title={t('reserves.loadFailed')} />
  return (
    <div>
      <ViewBar
        hint={t(`reserves.basisHint.${basis}`)}
        actions={
          <>
            <Segmented
              ariaLabel={t('reserves.basis.label')}
              value={basis}
              options={BASES.map((key) => ({ key, label: t(`reserves.basis.${key}`) }))}
              onChange={(key) => setParams({ view: 'overview', basis: key }, { replace: true })}
            />
            {mayFixReserves(actingRole) && (
              <Button onClick={() => setFixing(true)}>
                <CalendarCheck2 />
                {t('reserves.actions.fix')}
              </Button>
            )}
          </>
        }
      />
      {missingRates > 0 && (
        <Callout
          tone="warn"
          className="mb-4"
          title={t('portfolio.credit.exposureMissing', { count: missingRates })}
        />
      )}
      {components.length ? (
        <>
          <ComponentsTable sums={components} basis={basis} previous={last?.components} />
          <p className="mt-3 text-caption text-slate-600">
            {t('reserves.inUzs')}
            {last && ` ${t('reserves.comparedWith', { date: formatDate(last.as_of, locale) })}`}
          </p>
        </>
      ) : (
        <Card className="p-6">
          <EmptyState title={t('reserves.empty')} hint={t('reserves.emptyHint')} />
        </Card>
      )}
      {fixing && <FixModal onClose={() => setFixing(false)} onFixed={(id) => void navigate(`/reserves/${id}`)} />}
    </div>
  )
}
