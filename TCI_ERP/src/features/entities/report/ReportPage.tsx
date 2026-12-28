/**
 * Risk Report as a document: /entities/:id/report?lang=&type=&ccy=
 *
 * The A4 face of the report (the online face is the company card's Overview
 * tab — both render RiskReportBody over useRiskReport). Print gives the same
 * page through report.css: the running header is the `thead` of a one-cell
 * layout table, so it repeats on every page, and the footer is drawn in the
 * @page margin boxes with "page x of y".
 *
 * The report language is independent of the UI language (useFixedT loads it
 * on demand).
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { usePrintScale } from '../../account/uiScaleApi'
import type { TFunction } from 'i18next'
import { ArrowLeft, Minus, MoveHorizontal, Plus, Printer } from 'lucide-react'

import { Button, LinkButton, Spinner } from '../../../components/ui'
import { useFixedT } from '../../../i18n/useFixedT'
import { BRAND } from '../../../lib/brand'
import { formatLongDate } from '../../../lib/format'
import type { DisplayCurrency } from '../financials/fx'
import { refName } from '../api'
import { cssString, pageCounterContent } from './printRules'
import { PHONE_ZOOM, fitZoom, isPhone, stepZoom } from './zoom'
import { ReportCover, RiskReportBody, RunningHeader } from './RiskReportDocument'
import { useRiskReport } from './useRiskReport'
import './report.css'

type Lang = 'en' | 'ru' | 'uz'

export function ReportPage() {
  // A4 is laid out at 100 %, whatever size the screen uses (0076).
  usePrintScale()
  const { id = '' } = useParams()
  const [searchParams] = useSearchParams()
  const langParam = searchParams.get('lang')
  const lang: Lang = langParam === 'en' || langParam === 'uz' ? langParam : 'ru'
  const reportType = searchParams.get('type') === 'management' ? 'management' : 'statutory'
  const ccyParam = searchParams.get('ccy')
  const displayCurrency: DisplayCurrency =
    ccyParam === 'UZS' || ccyParam === 'USD' || ccyParam === 'EUR' ? ccyParam : 'original'

  const { t, ready: languageReady } = useFixedT(lang)
  const report = useRiskReport({ entityId: id, locale: lang, reportType, displayCurrency })
  const entity = report.entity

  // Opens as large as the window allows; the reader's own zoom wins after that.
  const viewport = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(() => document.documentElement.clientWidth)
  const [chosen, setChosen] = useState<number | null>(null)
  const shown = !report.loading && languageReady && entity !== null
  useLayoutEffect(() => {
    const box = viewport.current
    if (!box) return
    const measure = () => setWidth(box.clientWidth)
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(box)
    return () => watch.disconnect()
  }, [shown])
  const phone = isPhone(width)
  const zoom = phone ? PHONE_ZOOM : (chosen ?? fitZoom(width))

  // The name the browser offers for the PDF.
  const title = entity ? `${t('report.title')} — ${entity.name} — ${report.today.toISOString().slice(0, 10)}` : ''
  useEffect(() => {
    if (!title) return
    const before = document.title
    document.title = title
    return () => {
      document.title = before
    }
  }, [title])

  if (report.loading || !languageReady) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner />
      </div>
    )
  }
  if (!entity) return null

  return (
    <div
      className={`rpt min-h-screen ${phone ? 'is-reflow' : ''}`}
      lang={lang}
      style={{ '--rpt-zoom': zoom } as CSSProperties}
    >
      <PrintPageRules t={t} />

      <div className="rpt-toolbar">
        <LinkButton variant="ghost" size="sm" to={`/entities/${id}`} className="justify-self-start">
          <ArrowLeft aria-hidden />
          {t('report.backToBuyer')}
        </LinkButton>
        {phone ? (
          <span className="truncate font-semibold">{entity.name}</span>
        ) : (
          <div className="rpt-zoom" role="group" aria-label={t('report.zoom.label')}>
            <Button
              variant="ghost"
              size="sm"
              aria-label={t('report.zoom.out')}
              title={t('report.zoom.out')}
              onClick={() => setChosen(stepZoom(zoom, -1))}
            >
              <Minus aria-hidden />
            </Button>
            <output data-report-zoom>{Math.round(zoom * 100)}%</output>
            <Button
              variant="ghost"
              size="sm"
              aria-label={t('report.zoom.in')}
              title={t('report.zoom.in')}
              onClick={() => setChosen(stepZoom(zoom, 1))}
            >
              <Plus aria-hidden />
            </Button>
            <Button variant="ghost" size="sm" aria-pressed={chosen === null} onClick={() => setChosen(null)}>
              <MoveHorizontal aria-hidden />
              {t('report.zoom.fit')}
            </Button>
          </div>
        )}
        <Button size="sm" className="justify-self-end" aria-label={t('report.print')} onClick={() => window.print()}>
          <Printer aria-hidden />
          {!phone && t('report.print')}
        </Button>
      </div>

      <div className="rpt-viewport" ref={viewport}>
        <article className="rpt-sheet">
          <table className="rpt-layout">
            <thead>
              <tr>
                <td>
                  <RunningHeader t={t} name={entity.name} date={formatLongDate(report.today, lang)} />
                </td>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <ReportCover
                    t={t}
                    name={entity.name}
                    facts={[
                      refName(entity.countries, lang),
                      refName(entity.industries, lang),
                      entity.registration_number && `${t('report.registrationId')}: ${entity.registration_number}`,
                    ]}
                  />
                  <RiskReportBody report={{ ...report, entity }} t={t} locale={lang} variant="print" />
                  <div className="rpt-footer">
                    <span>
                      © {BRAND.copyright} {report.today.getFullYear()}
                    </span>
                    <span>{t('report.tagline')}</span>
                    <span>{entity.name}</span>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </article>
      </div>
    </div>
  )
}

const PAGE = '\u0001'
const PAGES = '\u0002'

/** The A4 page and its footer, in the report language. The margin boxes are
 * the only place "page x of y" can be drawn, and their content must be a
 * literal — hence a generated rule rather than a class. */
function PrintPageRules({ t }: { t: TFunction }) {
  const box =
    "font-family: 'Inter Variable', sans-serif; font-size: 7pt; vertical-align: top; padding-top: 2.5mm; border-top: 0.6pt solid #dde1ea;"
  const css = `@page {
  size: A4;
  margin: 11mm 13mm 15mm;
  @bottom-left { content: ${cssString(`© ${BRAND.copyright} ${new Date().getFullYear()}`)}; color: #575f6c; ${box} }
  @bottom-center { content: ${cssString(`${t('report.tagline')}`)}; color: #575f6c; ${box} }
  @bottom-right { content: ${pageCounterContent(t('report.pageOf', { page: PAGE, pages: PAGES }), PAGE, PAGES)}; color: #575f6c; ${box} }
}`
  return <style>{css}</style>
}
