/** Calculates the reserves for a reporting day and keeps them: the result is
 * shown first, on both bases; kept, it never changes. */

import { CalendarCheck2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button, Callout, DateInput, Field, Input, Modal, Spinner } from '../../components/ui'
import { todayIso } from '../../components/ui/dateEntry'
import { formatAmount } from '../../lib/format'
import { refusalOr } from '../../lib/optimistic'
import { useFixValuation, useReservePosition, useValuations } from './api'
import { BASES, VALUATION_WINDOW_DAYS, lastQuarterEnd, sumLines, totalOf } from './model'

function daysBefore(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - days)
  return d.toISOString().slice(0, 10)
}

export function FixModal({ onClose, onFixed }: { onClose: () => void; onFixed: (id: string) => void }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const today = todayIso()
  const last = useValuations().data?.find((v) => v.cancelled_at === null)
  const quarter = lastQuarterEnd(today)
  const [chosen, setChosen] = useState<string | null>(null)
  const asOf = chosen ?? (last && last.as_of >= quarter ? today : quarter)
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const fix = useFixValuation()
  const { data, isFetching } = useReservePosition(asOf)
  const { components, missingRates } = useMemo(() => sumLines(data ?? []), [data])
  const taken = !!last && last.as_of >= asOf
  const outside = asOf !== '' && (asOf > today || asOf < daysBefore(today, VALUATION_WINDOW_DAYS))

  const send = async () => {
    setError(null)
    try {
      onFixed(await fix.mutateAsync({ asOf, note: note.trim() }))
    } catch (failure) {
      setError(refusalOr(failure, 'common.saveFailed'))
    }
  }
  const money = (v: number) => `${formatAmount(v, locale, 0)} UZS`
  return (
    <Modal
      open
      size="form"
      icon={<CalendarCheck2 />}
      title={t('reserves.fix.title')}
      description={t('reserves.fix.description')}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            onClick={() => void send()}
            loading={fix.isPending}
            disabled={!asOf || taken || outside || isFetching || missingRates > 0}
          >
            {t('reserves.fix.confirm')}
          </Button>
        </>
      }
    >
      {error && <Callout tone="neg" title={t(error)} />}
      {missingRates > 0 && !isFetching && <Callout tone="warn" title={t('reserves.errors.rateMissing')} />}
      <Field
        label={t('reserves.columns.asOf')}
        hint={t('reserves.fix.dayHint')}
        error={outside ? t('reserves.errors.day') : taken ? t('reserves.errors.exists') : undefined}
      >
        <DateInput value={asOf} onChange={setChosen} max={today} />
      </Field>
      <Field label={t('reserves.fix.note')}>
        <Input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <div className="col-span-full grid gap-4 sm:grid-cols-2" data-fix-preview aria-busy={isFetching}>
        {BASES.map((b) => {
          const f = totalOf(components, b)
          return (
            <div key={b} className="rounded-lg bg-slate-50 px-5 py-4">
              <p className="text-small text-slate-600">{t(`reserves.basis.${b}`)}</p>
              {isFetching ? (
                <Spinner label={t('common.loading')} />
              ) : (
                <>
                  <p className="text-title font-semibold text-slate-800 tabular-nums">{money(f.net)}</p>
                  <p className="text-caption text-slate-600">
                    {t('reserves.fix.grossAndCeded', { gross: money(f.gross), ceded: money(f.ceded) })}
                  </p>
                </>
              )}
            </div>
          )
        })}
      </div>
    </Modal>
  )
}
