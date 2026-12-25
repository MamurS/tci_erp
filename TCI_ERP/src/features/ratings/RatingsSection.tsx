/**
 * «Кредитные рейтинги» (0122) — where a credit analyst works: whom to rate
 * and why, every grade in force, the auto decision thresholds. «Установить
 * рейтинг» and «Установить ADT» ask for the buyer and open the form on its
 * card, beside the figures the grade rests on. Admin reads.
 */

import { BadgeCheck, Gauge, ListChecks, Zap } from 'lucide-react'
import { lazy, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router-dom'

import { useAuth } from '../../auth/AuthContext'
import { Button, Field, KpiCard, Modal, SectionPage } from '../../components/ui'
import { hasCapability } from '../../lib/creditAnalysis'
import { formatAmount } from '../../lib/format'
import { EntityPicker } from '../entities/EntityPicker'
import { useRatingWorklist } from '../limits/workbench/api'
import { useCurrentRatings, useLiveAdts } from './api'
import { RATING_VIEWS, adtNeedsWork, adtPath, parseRatingView, ratePath } from './views'

const RatingsView = lazy(() => import('../limits/workbench/RatingsView').then((m) => ({ default: m.RatingsView })))
const RegisterView = lazy(() => import('./RegisterView').then((m) => ({ default: m.RegisterView })))
const AdtView = lazy(() => import('./AdtView').then((m) => ({ default: m.AdtView })))
const AutoDecisionsView = lazy(() =>
  import('../limits/workbench/AutoDecisionsView').then((m) => ({ default: m.AutoDecisionsView })),
)

export function RatingsSection() {
  const { t } = useTranslation()
  const { roles } = useAuth()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [picking, setPicking] = useState<'rate' | 'adt' | null>(null)
  const [buyer, setBuyer] = useState<string | null>(null)
  const view = parseRatingView(params.get('view'))
  const work = useRatingWorklist()
  const current = useCurrentRatings()
  const adts = useLiveAdts()
  const counts = { work: work.data?.length, register: current.data?.length, adt: adts.data?.length, auto: undefined }
  const open = (what: 'rate' | 'adt') => {
    setBuyer(null)
    setPicking(what)
  }

  return (
    <>
      <SectionPage
        title={t('nav.ratings')}
        subtitle={t('ratings.subtitle')}
        actions={
          hasCapability(roles, 'rate') ? (
            <span className="inline-flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => open('adt')}>
                <Zap />
                {t('limits.adt.actions.set')}
              </Button>
              <Button onClick={() => open('rate')}>
                <Gauge />
                {t('ratings.setRating')}
              </Button>
            </span>
          ) : undefined
        }
        tabs={RATING_VIEWS.map((key) => ({
          key,
          label: t(`ratings.views.${key}`),
          count: key === 'auto' ? undefined : counts[key] || null,
        }))}
        active={view}
        onChange={(key) => setParams({ view: key }, { replace: true })}
        figures={<Figures />}
      >
        {view === 'work' ? (
          <RatingsView />
        ) : view === 'register' ? (
          <RegisterView />
        ) : view === 'adt' ? (
          <AdtView />
        ) : (
          <AutoDecisionsView />
        )}
      </SectionPage>

      {picking && (
        <Modal
          open
          size="md"
          icon={picking === 'rate' ? <Gauge /> : <Zap />}
          title={t(picking === 'rate' ? 'ratings.setRating' : 'limits.adt.actions.set')}
          description={t(picking === 'rate' ? 'ratings.pickHint' : 'ratings.pickAdtHint')}
          onClose={() => setPicking(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setPicking(null)}>
                {t('common.cancel')}
              </Button>
              <Button
                disabled={!buyer}
                onClick={() => buyer && navigate(picking === 'rate' ? ratePath(buyer) : adtPath(buyer))}
              >
                {t('ratings.goOn')}
              </Button>
            </>
          }
        >
          <Field label={t('limits.fields.buyer')}>
            <EntityPicker value={buyer} onChange={setBuyer} allowRequest autoFocus />
          </Field>
        </Modal>
      )}
    </>
  )
}

function Figures() {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const work = useRatingWorklist().data
  const current = useCurrentRatings().data
  const adts = useLiveAdts().data
  const n = (v: number | undefined) => (v === undefined ? undefined : formatAmount(v, locale))
  const stopped = adts?.filter(adtNeedsWork).length
  return (
    <>
      <KpiCard tone="inverse" icon={<ListChecks />} label={t('ratings.figures.work')} value={n(work?.length)} to="/ratings?view=work" />
      <KpiCard
        tone="inverse"
        icon={<BadgeCheck />}
        label={t('ratings.figures.unconfirmed')}
        value={n(current?.filter((r) => !r.confirmed_at).length)}
        to="/ratings?view=register"
      />
      <KpiCard tone="inverse" icon={<Gauge />} label={t('ratings.figures.rated')} value={n(current?.length)} to="/ratings?view=register" />
      <KpiCard
        tone="inverse"
        icon={<Zap />}
        label={t('ratings.figures.adt')}
        value={n(adts?.length)}
        meta={stopped ? t('ratings.figures.adtStopped', { count: stopped }) : undefined}
        to="/ratings?view=adt"
      />
    </>
  )
}
