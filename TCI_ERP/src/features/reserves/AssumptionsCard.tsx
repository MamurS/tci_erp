/** Admin › «Резервы»: the assumptions every calculation uses. A calculation
 * already kept carries its own copy and does not move. */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { AmountInput, Button, Callout, Card, Field, SectionTitle, useFlash } from '../../components/ui'
import { parseAmount } from '../../components/ui/amount'
import { refusalOr } from '../../lib/optimistic'
import { useReserveAssumptions, useSetAssumptions } from './api'
import { assumptionsValid } from './model'
import type { Assumptions } from './model'

const STATUTORY = ['acquisition_pct', 'prevention_pct', 'handling_pct', 'ibnr_min_pct'] as const
const ESTIMATE = ['loss_ratio_pct', 'reporting_lag_months'] as const
const AGES = [0, 1, 2, 3] as const

type Draft = Record<string, string>
const toDraft = (a: Assumptions): Draft => ({
  ...Object.fromEntries([...STATUTORY, ...ESTIMATE].map((k) => [k, String(a[k])])),
  ...Object.fromEntries(AGES.map((i) => [`overdue${i}`, String(a.overdue_pct[i])])),
})
function fromDraft(d: Draft): Assumptions {
  const n = (k: string) => parseAmount(d[k] ?? '') ?? Number.NaN
  return {
    acquisition_pct: n('acquisition_pct'),
    prevention_pct: n('prevention_pct'),
    handling_pct: n('handling_pct'),
    ibnr_min_pct: n('ibnr_min_pct'),
    loss_ratio_pct: n('loss_ratio_pct'),
    reporting_lag_months: n('reporting_lag_months'),
    overdue_pct: AGES.map((i) => n(`overdue${i}`)),
  }
}

export function ReserveAssumptionsCard() {
  const { t } = useTranslation()
  const { data } = useReserveAssumptions()
  const save = useSetAssumptions()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saved, flashSaved] = useFlash()
  const shown = draft ?? (data ? toDraft(data) : null)
  const next = draft ? fromDraft(draft) : null
  const valid = next !== null && assumptionsValid(next)
  const input = (key: string, label: string, hint?: string, months = false) => (
    <Field key={key} label={label} hint={hint}>
      <AmountInput
        value={shown?.[key] ?? ''}
        decimals={months ? 0 : 2}
        suffix={months ? undefined : '%'}
        onChange={(plain) => {
          setError(null)
          setDraft({ ...shown!, [key]: plain })
        }}
      />
    </Field>
  )
  const grid = 'grid items-start gap-x-6 gap-y-4 sm:grid-cols-2 xl:grid-cols-4'
  return (
    <Card className="flex flex-col gap-5 p-5">
      <SectionTitle hint={t('reserves.assumptions.hint')}>{t('reserves.assumptions.title')}</SectionTitle>
      {shown && (
        <>
          <h3 className="text-small font-semibold text-slate-700">{t('reserves.basis.statutory')}</h3>
          <div className={grid}>
            {STATUTORY.map((k) => input(k, t(`reserves.assumptions.${k}`), t(`reserves.assumptions.hints.${k}`)))}
          </div>
          <h3 className="text-small font-semibold text-slate-700">{t('reserves.basis.estimate')}</h3>
          <div className={grid}>
            {ESTIMATE.map((k) =>
              input(k, t(`reserves.assumptions.${k}`), t(`reserves.assumptions.hints.${k}`), k === 'reporting_lag_months'),
            )}
          </div>
          <div>
            <h3 className="text-small font-semibold text-slate-700">{t('reserves.assumptions.overdue_pct')}</h3>
            <p className="mt-1 text-small text-slate-600">{t('reserves.assumptions.hints.overdue_pct')}</p>
          </div>
          <div className={grid}>{AGES.map((i) => input(`overdue${i}`, t(`reserves.assumptions.ages.${i}`)))}</div>
        </>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-small text-slate-600">
          {draft && !valid ? t('reserves.errors.assumptions') : t('reserves.assumptions.rule')}
        </span>
        <Button
          disabled={!draft || !valid}
          loading={save.isPending}
          done={saved}
          onClick={() =>
            next &&
            save.mutate(next, {
              onSuccess: () => {
                setDraft(null)
                flashSaved()
              },
              onError: (failure) => setError(t(refusalOr(failure, 'common.saveFailed'))),
            })
          }
        >
          {t('common.save')}
        </Button>
      </div>
      {error && <Callout tone="neg" title={error} />}
    </Card>
  )
}
