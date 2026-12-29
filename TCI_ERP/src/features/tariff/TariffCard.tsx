/** «Расчёт тарифа» of a submission or a policy: the answer first, what the
 * recommended rate is made of, then — on request — how it was calculated and
 * the calculations kept. It informs; nothing is refused by it. */

import { BookmarkPlus, Calculator } from 'lucide-react'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { useAuth } from '../../auth/AuthContext'
import { Badge, Button, COL, Callout, Card, Field, GradeBadge, Modal, SectionTitle, Table, Textarea } from '../../components/ui'
import { EM_DASH, formatAmount, formatDate, formatPercent, formatRate } from '../../lib/format'
import { refusalOr } from '../../lib/optimistic'
import { draftFromTerms } from '../policies/terms/model'
import type { TermsRow } from '../policies/terms/model'
import { useKeepTariff, useKeptTariffs, useTariff } from './api'
import { VERDICT_TONE, mayKeepTariff } from './model'
import type { KeptTariff, Tariff, TariffScope } from './model'
import { RateParts, RateScale } from './parts'
import { BuyerGrade } from '../entities/rating/BuyerGrade'

export function TariffCard({ scope, id, terms, version }: { scope: TariffScope; id: string; terms: TermsRow; version: string }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const { roles } = useAuth()
  const { data } = useTariff(scope, id, draftFromTerms(terms))
  const { data: kept } = useKeptTariffs(scope, id, version)
  const [open, setOpen] = useState(false)
  const [keeping, setKeeping] = useState(false)
  if (!data) return null
  const money = (v: number | null) => (v === null ? EM_DASH : `${formatAmount(v, locale, 0)} ${data.currency ?? ''}`)
  return (
    <Card className="p-5" data-tariff>
      <SectionTitle
        className="mb-4"
        hint={t('tariff.hint')}
        actions={
          mayKeepTariff(roles) &&
          data.technical_rate !== null && (
            <Button variant="secondary" size="sm" onClick={() => setKeeping(true)}>
              <BookmarkPlus aria-hidden />
              {t('tariff.keep.action')}
            </Button>
          )
        }
      >
        {t('tariff.title')}
      </SectionTitle>

      {data.missing.length > 0 ? (
        <p className="text-small text-slate-600">
          {t('tariff.missing', { terms: data.missing.map((m) => t(`requests.terms.${m}`)).join(', ') })}
        </p>
      ) : (
        <>
          <div className="grid items-start gap-x-10 gap-y-6 lg:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-4">
              <div>
                <p className="flex flex-wrap items-center justify-between gap-2 text-small text-slate-600">
                  {t('tariff.recommended')}
                  {data.verdict && <Badge tone={VERDICT_TONE[data.verdict]}>{t(`tariff.verdicts.${data.verdict}`)}</Badge>}
                </p>
                <p className="font-display text-display leading-tight font-bold text-accent-700 tabular-nums" data-technical-rate>
                  {formatRate(data.technical_rate, locale)}
                </p>
              </div>
              <RateScale tariff={data} />
              {data.verdict && (
                <p className="text-small text-slate-700" data-tariff-verdict>
                  {t(`tariff.says.${data.verdict}`, {
                    ratio: formatPercent((data.loss_ratio_pct ?? 0) / 100, locale, 0),
                    gap: money(Math.abs((data.technical_premium ?? 0) - (data.offered_premium ?? 0))),
                  })}
                </p>
              )}
            </div>
            <RateParts tariff={data} />
          </div>
          <Button variant="secondary" size="sm" className="mt-5" onClick={() => setOpen(true)}>
            <Calculator aria-hidden />
            {t('tariff.showHow')}
          </Button>
          {open && (
            <Modal
              open
              size="xl"
              icon={<Calculator />}
              title={t('tariff.showHow')}
              description={`${t('tariff.recommended')}: ${formatRate(data.technical_rate, locale)}`}
              onClose={() => setOpen(false)}
            >
              <How tariff={data} money={money} locale={locale} />
            </Modal>
          )}
        </>
      )}
      {kept && kept.length > 0 && <Kept rows={kept} locale={locale} />}
      {keeping && <KeepModal scope={scope} id={id} rate={formatRate(data.technical_rate, locale)} onClose={() => setKeeping(false)} />}
    </Card>
  )
}

function How({ tariff, money, locale }: { tariff: Tariff; money: (v: number | null) => string; locale: string }) {
  const { t } = useTranslation()
  const { model, experience } = tariff
  const without = tariff.buyers.filter((b) => b.limit === null).length
  return (
    <div className="flex flex-col gap-6" data-tariff-how>
      <ol className="grid items-start gap-x-8 gap-y-5 md:grid-cols-3">
        <Step n={1} title={t('tariff.how.debt')} figure={money(model.outstanding)}>
          {t('tariff.how.debtHow', { turnover: money(model.turnover), count: model.days ?? 0 })}{' '}
          {model.capped
            ? t('tariff.how.capped')
            : t('tariff.how.split', { named: money(model.named_debt), small: money(model.small_debt) })}
          {model.small_uncovered && ` ${t('tariff.how.smallUncovered')}`}
        </Step>
        <Step n={2} title={t('tariff.how.claims')} figure={money(model.net)}>
          {t('tariff.how.claimsHow', { n: formatAmount(model.claims_expected, locale, 1), rate: formatRate(model.rate, locale) })}
        </Step>
        <Step n={3} title={t('tariff.how.experience')} figure={experience.rate === null ? EM_DASH : formatRate(experience.rate, locale)}>
          {experience.rate === null
            ? t('tariff.how.noExperience')
            : t('tariff.how.experienceHow', {
                incurred: money(experience.incurred),
                turnover: money(experience.covered_turnover),
                weight: formatPercent(experience.weight_pct / 100, locale, 0),
              })}
          {experience.rates_missing > 0 && ` ${t('tariff.how.ratesMissing')}`}
        </Step>
      </ol>
      {tariff.buyers.length > 0 && (
        <Table dense fillMin="14rem" columns={[COL.fill, COL.grade, COL.amount, COL.pct, COL.amount]}>
          <thead>
            <tr>
              <th>{t('tariff.columns.buyer')}</th>
              <th>{t('tariff.columns.grade')}</th>
              <th className="num">{t('tariff.columns.limit', { currency: tariff.currency })}</th>
              <th className="num">{t('tariff.columns.default')}</th>
              <th className="num">{t('tariff.columns.expected')}</th>
            </tr>
          </thead>
          <tbody>
            {tariff.buyers.map((b, i) => (
              <tr key={b.entity_id ?? i}>
                <td>
                  {b.entity_id ? (
                    <Link to={`/entities/${b.entity_id}`} className="text-accent-700 hover:underline">
                      {b.name}
                    </Link>
                  ) : (
                    b.name
                  )}
                </td>
                <td>{b.grade === 'unrated' ? <span className="text-slate-500">{t('tariff.columns.unrated')}</span> : (b.entity_id ? <BuyerGrade entityId={b.entity_id} grade={b.grade} /> : <GradeBadge grade={b.grade} />)}</td>
                <td className="num">{b.limit === null ? t(`tariff.states.${b.status}`) : formatAmount(b.limit, locale, 0)}</td>
                <td className="num">{b.limit === null ? EM_DASH : formatRate(b.default_pct, locale)}</td>
                <td className="num">{b.expected === null ? EM_DASH : formatAmount(b.expected, locale, 0)}</td>
              </tr>
            ))}
            {model.small_debt > 0 && (
              <tr>
                <td className="text-slate-600">{t('tariff.columns.small')}</td>
                <td />
                <td className="num">{EM_DASH}</td>
                <td className="num">{formatRate(model.small_default_pct, locale)}</td>
                <td className="num">{formatAmount(model.small_expected, locale, 0)}</td>
              </tr>
            )}
          </tbody>
        </Table>
      )}
      <p className="text-caption text-slate-600">
        {without > 0 && `${t('tariff.how.without', { count: without })} `}
        {t('tariff.how.assumptions')}
      </p>
    </div>
  )
}

function Step({ n, title, figure, children }: { n: number; title: string; figure: string; children: ReactNode }) {
  return (
    <li className="min-w-0">
      <p className="text-small font-medium text-slate-700">
        {n}. {title}
      </p>
      <p className="text-lead font-semibold wrap-anywhere text-slate-800 tabular-nums">{figure}</p>
      <p className="text-small text-slate-600">{children}</p>
    </li>
  )
}

function Kept({ rows, locale }: { rows: KeptTariff[]; locale: string }) {
  const { t } = useTranslation()
  return (
    <section className="mt-4 border-t border-slate-100 pt-4" data-tariff-kept>
      <h3 className="mb-2 text-small font-semibold text-slate-700">{t('tariff.keep.list')}</h3>
      <ul className="flex flex-col gap-2 text-small">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-slate-600">
            <span className="tabular-nums">{formatDate(r.created_at, locale)}</span>
            <span className="text-slate-800">{t(`tariff.occasions.${r.occasion}`)}</span>
            <span className="tabular-nums">
              {t('tariff.keep.rates', { offered: formatRate(r.offered_rate, locale), technical: formatRate(r.technical_rate, locale) })}
            </span>
            {r.verdict && <Badge tone={VERDICT_TONE[r.verdict]}>{t(`tariff.verdicts.${r.verdict}`)}</Badge>}
            {r.note && <span className="w-full wrap-anywhere text-slate-700">{r.note}</span>}
          </li>
        ))}
      </ul>
    </section>
  )
}

function KeepModal({ scope, id, rate, onClose }: { scope: TariffScope; id: string; rate: string; onClose: () => void }) {
  const { t } = useTranslation()
  const keep = useKeepTariff(scope, id)
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  return (
    <Modal
      open
      icon={<BookmarkPlus />}
      title={t('tariff.keep.title')}
      description={t('tariff.keep.description', { rate })}
      unsaved={note.trim() !== ''}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            loading={keep.isPending}
            onClick={() => keep.mutate(note, { onSuccess: onClose, onError: (e) => setError(t(refusalOr(e, 'common.saveFailed'))) })}
          >
            {t('tariff.keep.confirm')}
          </Button>
        </>
      }
    >
      <Field label={t('tariff.keep.note')} hint={t('tariff.keep.noteHint')}>
        <Textarea value={note} maxLength={1000} rows={3} onChange={(e) => setNote(e.target.value)} />
      </Field>
      {error && <Callout tone="neg" title={error} />}
    </Modal>
  )
}
