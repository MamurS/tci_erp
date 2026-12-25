/** Admin › «Тариф»: what every calculation assumes. A kept calculation
 * carries its own copy and does not move. */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { AmountInput, Button, Callout, Card, Field, SectionTitle, useFlash } from '../../components/ui'
import { parseAmount } from '../../components/ui/amount'
import { refusalOr } from '../../lib/optimistic'
import { useSetTariffAssumptions, useTariffAssumptions } from './api'
import { DEFAULT_GRADES, LOSS_ASSUMPTIONS, RATE_ASSUMPTIONS, assumptionsValid } from './model'
import type { DefaultGrade, TariffAssumptions } from './model'

type Draft = Record<string, string>
const FIGURES = [...LOSS_ASSUMPTIONS, ...RATE_ASSUMPTIONS] as const
const toDraft = (a: TariffAssumptions): Draft => ({
  ...Object.fromEntries(DEFAULT_GRADES.map((g) => [g, String(a.default_pct[g])])),
  ...Object.fromEntries(FIGURES.map((k) => [k, String(a[k])])),
})
function fromDraft(d: Draft): TariffAssumptions {
  const n = (k: string) => parseAmount(d[k] ?? '') ?? Number.NaN
  return {
    default_pct: Object.fromEntries(DEFAULT_GRADES.map((g) => [g, n(g)])) as Record<DefaultGrade, number>,
    ...(Object.fromEntries(FIGURES.map((k) => [k, n(k)])) as Omit<TariffAssumptions, 'default_pct'>),
  }
}

export function TariffAssumptionsCard() {
  const { t } = useTranslation()
  const { data } = useTariffAssumptions()
  const save = useSetTariffAssumptions()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saved, flashSaved] = useFlash()
  const shown = draft ?? (data ? toDraft(data) : null)
  const next = draft ? fromDraft(draft) : null
  const valid = next !== null && assumptionsValid(next)
  const input = (key: string, label: string, hint?: string) => (
    <Field key={key} label={label} hint={hint}>
      <AmountInput
        value={shown?.[key] ?? ''}
        decimals={key.endsWith('_years') ? 0 : 3}
        suffix={key.endsWith('_years') ? undefined : '%'}
        onChange={(plain) => {
          setError(null)
          setDraft({ ...shown!, [key]: plain })
        }}
      />
    </Field>
  )
  const figure = (k: (typeof FIGURES)[number]) => input(k, t(`tariff.assumptions.${k}`), t(`tariff.assumptions.hints.${k}`))
  const grid = 'grid items-start gap-x-6 gap-y-4 sm:grid-cols-2 xl:grid-cols-4'
  return (
    <Card className="flex flex-col gap-5 p-5">
      <SectionTitle hint={t('tariff.assumptions.hint')}>{t('tariff.assumptions.title')}</SectionTitle>
      {shown && (
        <>
          <div>
            <h3 className="text-small font-semibold text-slate-700">{t('tariff.assumptions.defaults')}</h3>
            <p className="mt-1 text-small text-slate-600">{t('tariff.assumptions.defaultsHint')}</p>
          </div>
          <div className="grid items-start gap-x-6 gap-y-4 sm:grid-cols-3 xl:grid-cols-5">
            {DEFAULT_GRADES.map((g) => input(g, g === 'unrated' || g === 'small' ? t(`tariff.assumptions.${g}`) : g))}
          </div>
          <h3 className="text-small font-semibold text-slate-700">{t('tariff.assumptions.losses')}</h3>
          <div className={grid}>{LOSS_ASSUMPTIONS.map(figure)}</div>
          <h3 className="text-small font-semibold text-slate-700">{t('tariff.assumptions.rate')}</h3>
          <div className={grid}>{RATE_ASSUMPTIONS.map(figure)}</div>
        </>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-small text-slate-600">{t(draft && !valid ? 'tariff.errors.assumptions' : 'tariff.assumptions.rule')}</span>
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
