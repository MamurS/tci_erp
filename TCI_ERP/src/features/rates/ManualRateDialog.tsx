/** A rate typed by a person: for a statement's date (fixed by the caller), or
 * any currency and day from the rates screen. */

import { Banknote } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { AmountInput, Button, Callout, DateInput, Field, Modal, Select } from '../../components/ui'
import { parseAmount } from '../../components/ui/amount'
import { todayIso } from '../../components/ui/dateEntry'
import { formatDate } from '../../lib/format'
import { refusalOr } from '../../lib/optimistic'
import { useSaveManualRate } from './api'

interface Props {
  /** The currency and the day are given: only the rate is asked. */
  need?: { ccy: string; date: string }
  currencies?: readonly string[]
  onClose: () => void
}

export function ManualRateDialog({ need, currencies = [], onClose }: Props) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const [ccy, setCcy] = useState(need?.ccy ?? currencies[0] ?? 'USD')
  const [date, setDate] = useState(need?.date ?? todayIso())
  const [raw, setRaw] = useState('')
  const [error, setError] = useState<string | null>(null)
  const save = useSaveManualRate()
  const rate = parseAmount(raw) ?? Number.NaN
  const valid = Number.isFinite(rate) && rate > 0 && date !== '' && date <= todayIso()

  return (
    <Modal
      icon={<Banknote />}
      open
      onClose={onClose}
      size={need ? undefined : 'form'}
      title={need ? t('fin.fx.manualTitle', { ccy, date: formatDate(date, locale) }) : t('rates.manual.title')}
      description={need ? undefined : t('rates.manual.hint')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            disabled={!valid}
            loading={save.isPending}
            onClick={() =>
              save.mutate({ ccy, date, rate }, { onSuccess: onClose, onError: (failure) => setError(t(refusalOr(failure, 'common.saveFailed'))) })
            }
          >
            {t('rates.manual.save')}
          </Button>
        </>
      }
    >
      {need && <p className="mb-3 text-small text-slate-500">{t('fin.fx.manualHint')}</p>}
      <div className={need ? '' : 'grid gap-x-6 gap-y-4 sm:grid-cols-3'}>
        {!need && (
          <>
            <Field label={t('rates.columns.currency')}>
              <Select value={ccy} onChange={(e) => setCcy(e.target.value)}>
                {currencies.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('rates.manual.date')}>
              <DateInput value={date} max={todayIso()} onChange={setDate} />
            </Field>
          </>
        )}
        <Field label={t('rates.manual.rate', { ccy })}>
          <AmountInput decimals={6} value={raw} onChange={setRaw} suffix="UZS" autoFocus={!!need} />
        </Field>
      </div>
      {error && (
        <div className="mt-4">
          <Callout tone="neg" title={error} />
        </div>
      )}
    </Modal>
  )
}
