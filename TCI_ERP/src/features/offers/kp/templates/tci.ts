/**
 * The TCI brochure: a fixed A4 layout (794 × 1123 px, inline styles, no
 * scripts, no event handlers). Ink, cobalt and one warm glow, large tight
 * type, much white space, and our own drawings (art.ts).
 *
 * Nine pages: 1 cover (white with the grade dial, dark with the globe of trade
 * routes, blue with the flow of deliveries), 2 what TCI is, 3 how it works
 * (diagram), 4 what is covered, 5 benefits, 6 credit limits, 7 from request to
 * policy, 8 FAQ, 9 contacts. The words are TCI_TEXTS (approved, hash-pinned);
 * the only dynamic values are the insurer's particulars, the manager's
 * contact, the client's name and the year, all from the offer's
 * server-composed data and all escaped.
 */

import { text, type DocLang } from '../format'
import type { OfferCover } from '../params'
import type { OfferData } from '../../model'
import { wrapLabel } from '../../../brochure/diagram'
import { flows, globe, gradeDial } from './art'
import {
  body,
  C,
  caption,
  e,
  FONT_BODY,
  headerBar,
  heading,
  insurerName,
  legalLine,
  LIT,
  MARGIN,
  pageBox,
  pageNumber,
  PAGE_W,
  rich,
  type,
  wordmark,
} from './shared'
import { TCI_TEXTS } from './tciTexts'

export interface BrochureContext {
  lang: DocLang
  cover: OfferCover
  data: OfferData
  /** The offer's date (ISO): its year is printed on the cover. */
  date: string
}

/** How many pages the brochure has (the offer letter is added after the cover). */
export const TCI_PAGE_COUNT = 9

const P = (value: string, size = 15, colour: string = C.text) =>
  `<p style="margin: 0; font-size: ${size}px; line-height: 1.6; color: ${colour};">${rich(value)}</p>`

const lead = (value: string, colour: string = C.muted) =>
  `<p style="margin: 0; max-width: 620px; font-size: 18px; line-height: 1.5; letter-spacing: -0.01em; color: ${colour};">${rich(value)}</p>`

const title = (value: string, colour: string = C.ink, size = 20) => `<div style="${type(size, colour, 600, 1.25)}">${e(value)}</div>`

const CARD = 'border-radius: 22px; box-sizing: border-box;'

const mark = (path: string, colour: string, size = 20) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 20 20" fill="none" stroke="${colour}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display: block; flex-shrink: 0; margin-top: 1px;" aria-hidden="true">${path}</svg>`
const TICK = '<circle cx="10" cy="10" r="8.5"></circle><path d="M6.4 10.3 L9 12.8 L13.7 7.6"></path>'
const CROSS = '<circle cx="10" cy="10" r="8.5"></circle><path d="M7 7 L13 13 M13 7 L7 13"></path>'

const item = (icon: string, colour: string, value: string, size = 15) =>
  `<div style="display: flex; gap: 12px; align-items: flex-start;">${mark(icon, colour)}<div style="font-size: ${size}px; line-height: 1.5;">${rich(value)}</div></div>`

function inner(ctx: BrochureContext, n: number, content: string, opts: { gap?: number; dark?: boolean; behind?: string } = {}): string {
  const dark = opts.dark ?? false
  return pageBox(
    `${opts.behind ?? ''}${headerBar(ctx.lang, ctx.data, dark)}${body(content, { gap: opts.gap })}${pageNumber(n, dark)}${legalLine(ctx.lang, ctx.data, dark)}`,
    dark ? { surface: LIT } : {},
  )
}

// ---------------------------------------------------------------------------
// 1. Cover
// ---------------------------------------------------------------------------

interface CoverStyle {
  surface: string
  dark: boolean
  /** The second half of the title, and the quiet lines around it. */
  accent: string
  quiet: string
  /** The foot: whom the document is for. */
  foot: string
  art: string
}

const at = (style: string, content: string) => `<div style="position: absolute; ${style}">${content}</div>`

/** Dark under the legal line, so its small print never crosses a drawing. */
const FADE = at(`left: 0; right: 0; bottom: 0; height: 90px; background: linear-gradient(to top, ${C.ink} 40%, rgba(10, 12, 28, 0));`, '')

/** The three covers: one composition, three drawings. */
export const COVER_STYLES: Readonly<Record<OfferCover, CoverStyle>> = {
  white: {
    surface: `background: ${C.white};`,
    dark: false,
    accent: C.cobalt500,
    quiet: C.muted,
    foot: `background: ${C.tint}; color: ${C.ink};`,
    art: at('left: 27px; bottom: 184px;', gradeDial(740, false)),
  },
  navy: {
    surface: LIT,
    dark: true,
    accent: '#9db8ff',
    quiet: C.onDark,
    foot: `background: rgba(10, 12, 28, 0.88); border: 1px solid rgba(255, 255, 255, 0.18); color: ${C.white};`,
    art: at('left: 97px; top: 470px;', globe(820, 'cover')) + FADE,
  },
  blue: {
    surface: `background: linear-gradient(160deg, ${C.cobalt500}, ${C.cobalt600} 45%, ${C.cobalt800});`,
    dark: true,
    accent: '#c3d3ff',
    quiet: C.onDark,
    foot: `background: ${C.ink}; color: ${C.white};`,
    art: at('left: 0; top: 500px;', flows(PAGE_W, 440)),
  },
}

function coverPage(ctx: BrochureContext): string {
  const t = TCI_TEXTS[ctx.lang].cover
  const s = COVER_STYLES[ctx.cover]
  const insurer = insurerName(ctx.data)
  const year = /^\d{4}/.exec(ctx.date)?.[0] ?? ''
  const client = text(ctx.data.client?.name)
  const clientName = [text(ctx.data.client?.legal_form), client].filter(Boolean).join(' ')
  // A long registered name steps down in size rather than pushing the foot
  // off the page.
  const clientSize = clientName.length <= 40 ? 24 : clientName.length <= 80 ? 19 : 15
  const main = s.dark ? C.white : C.ink
  return pageBox(
    `${s.art}
<div data-kp-cover="${ctx.cover}" style="position: relative; padding: 48px ${MARGIN}px 0; display: flex; justify-content: space-between; align-items: center; gap: 32px; font-size: 14px; line-height: 1.4; font-weight: 500; color: ${s.quiet};">
  ${wordmark(s.dark, 26)}
  <div style="min-width: 0; text-align: right; overflow-wrap: anywhere;">${e([insurer, year].filter(Boolean).join(' · '))}</div>
</div>
<div style="position: relative; padding: 64px ${MARGIN}px 0; display: flex; flex-direction: column; gap: 22px;">
  <div style="font-size: 17px; line-height: 1.3; font-weight: 500; color: ${s.quiet};">${e(t.kicker)}</div>
  <h1 style="margin: 0; ${type(57, main, 600, 1.06)}">${e(t.titleA)} <span style="color: ${s.accent};">${e(t.titleB)}</span></h1>
</div>
<div style="flex-grow: 1;"></div>
${client ? `<div style="position: relative; ${CARD} ${s.foot} flex-shrink: 0; margin: 0 ${MARGIN}px 56px; min-height: 112px; padding: 24px 28px; display: flex; flex-direction: column; justify-content: center; gap: 8px;">${caption(t.preparedFor, s.quiet)}<div data-kp-client style="${type(clientSize, s.dark ? C.white : C.ink, 600, 1.2)} overflow-wrap: anywhere;">${e(clientName)}</div></div>` : ''}
${legalLine(ctx.lang, ctx.data, s.dark)}`,
    { surface: s.surface },
  )
}

// ---------------------------------------------------------------------------
// 2. What TCI is
// ---------------------------------------------------------------------------

function whatPage(ctx: BrochureContext): string {
  const t = TCI_TEXTS[ctx.lang].what
  const chips = t.termChips
    .map(
      (c) =>
        `<span style="display: inline-block; border-radius: 999px; background: ${C.tintBlue}; color: ${C.cobalt800}; font-size: 12.5px; font-weight: 600; line-height: 1.3; padding: 7px 13px;">${e(c)}</span>`,
    )
    .join('')
  return inner(
    ctx,
    2,
    `${heading(t.title)}
<div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 32px;">${t.paragraphs.map((p) => P(p)).join('')}</div>
<div style="${CARD} ${LIT} position: relative; overflow: hidden; flex: 1 1 auto; min-height: 260px; padding: 36px 40px;">
  <div style="position: absolute; right: -84px; bottom: -28px;">${gradeDial(430, true)}</div>
  <div style="position: relative; max-width: 325px; ${type(28, C.white, 600, 1.24)}">${e(t.quote)}</div>
</div>
<div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 32px;">
  <div style="display: flex; flex-direction: column; gap: 14px;">${title(t.benefitsTitle)}${t.benefits.map((b) => item(TICK, C.cobalt500, b, 14.5)).join('')}</div>
  <div style="display: flex; flex-direction: column; gap: 14px;">${title(t.termsTitle)}<div style="font-size: 14.5px; line-height: 1.5;">${rich(t.terms)}</div><div style="display: flex; flex-wrap: wrap; gap: 8px;">${chips}</div></div>
</div>`,
  )
}

// ---------------------------------------------------------------------------
// 3. How it works
// ---------------------------------------------------------------------------

const DIAGRAM = {
  width: 682,
  height: 390,
  node: { w: 206, h: 78 },
  insurer: { x: 238, y: 26 },
  policyholder: { x: 26, y: 270 },
  buyer: { x: 450, y: 270 },
  chars: { side: 19, inner: 18, bottom: 24 },
} as const

function svgLabel(x: number, y: number, value: string, chars: number, anchor: 'start' | 'middle' | 'end', grow: 'centre' | 'down' | 'up', bold: boolean): string {
  const lines = wrapLabel(value, chars)
  const step = 17
  const first = grow === 'down' ? y : grow === 'up' ? y - (lines.length - 1) * step : y - ((lines.length - 1) * step) / 2
  const spans = lines.map((line, i) => `<tspan x="${x}" dy="${i === 0 ? 0 : step}">${e(line)}</tspan>`).join('')
  return `<text x="${x}" y="${first}" text-anchor="${anchor}" dominant-baseline="middle" font-family="${FONT_BODY}" font-size="13" font-weight="${bold ? 600 : 500}" fill="${bold ? C.ink : C.muted}" stroke="${C.tint}" stroke-width="6" stroke-linejoin="round" paint-order="stroke">${spans}</text>`
}

function svgNode(x: number, y: number, name: string, subtitle: string, fill: string, fg: string, quiet: string, stroke = fill): string {
  const { w, h } = DIAGRAM.node
  return `<g><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="20" fill="${fill}" stroke="${stroke}" stroke-width="1.5"></rect><text x="${x + w / 2}" y="${y + 34}" text-anchor="middle" font-family="${FONT_BODY}" font-size="18" font-weight="650" letter-spacing="-0.3" fill="${fg}">${e(name)}</text><text x="${x + w / 2}" y="${y + 56}" text-anchor="middle" font-family="${FONT_BODY}" font-size="12.5" fill="${quiet}">${e(subtitle)}</text></g>`
}

function diagram(lang: DocLang): string {
  const d = TCI_TEXTS[lang].how.diagram
  const { width, height, node, insurer: ins, policyholder: ph, buyer: by, chars } = DIAGRAM
  const markers = { ink: C.ink, cobalt: C.cobalt500, glow: C.glow, quiet: '#8d96a5' }
  const defs = Object.entries(markers)
    .map(
      ([name, colour]) =>
        `<marker id="kp-arrow-${name}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M1 1 L8 5 L1 9" fill="none" stroke="${colour}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path></marker>`,
    )
    .join('')
  const link = (path: string, colour: keyof typeof markers, dash = '') =>
    `<path d="${path}" fill="none" stroke="${markers[colour]}" stroke-width="2.2" stroke-linecap="round"${dash ? ` stroke-dasharray="${dash}"` : ''} marker-end="url(#kp-arrow-${colour})"></path>`
  const top = ins.y + node.h / 2
  const phMid = ph.x + node.w / 2
  const byMid = by.x + node.w / 2
  const right = ph.x + node.w
  return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" style="display: block;" role="img" aria-label="${e(TCI_TEXTS[lang].how.title)}"><defs>${defs}</defs>
${link(`M${phMid - 30} ${ph.y - 5} C${phMid - 30} 150 ${phMid} ${top - 12} ${ins.x - 6} ${top - 12}`, 'glow')}
${link(`M${ins.x - 6} ${top + 16} C${phMid + 70} ${top + 16} ${phMid + 34} 170 ${phMid + 34} ${ph.y - 6}`, 'cobalt')}
${link(`M${ins.x + node.w + 6} ${top} C${byMid - 10} ${top} ${byMid} 160 ${byMid} ${by.y - 6}`, 'cobalt')}
${link(`M${right + 6} ${ph.y + 24} H${by.x - 7}`, 'ink')}
${link(`M${by.x - 6} ${ph.y + 54} H${right + 7}`, 'quiet', '5 6')}
${svgNode(ins.x, ins.y, d.insurer, d.insurerSub, C.ink, C.white, C.onDark)}
${svgNode(ph.x, ph.y, d.policyholder, d.policyholderSub, C.cobalt500, C.white, C.white)}
${svgNode(by.x, by.y, d.buyer, d.buyerSub, C.white, C.ink, C.muted, C.line)}
${svgLabel(width / 2, ph.y + 3, d.sells, chars.bottom, 'middle', 'up', true)}
${svgLabel(width / 2, ph.y + 74, d.pays, chars.bottom, 'middle', 'down', false)}
${svgLabel(phMid - 44, 132, d.premium, chars.inner, 'middle', 'centre', true)}
${svgLabel(phMid + 72, 186, d.cover, chars.side, 'start', 'centre', true)}
${svgLabel(byMid - 22, 186, d.monitoring, chars.side, 'end', 'centre', true)}
</svg>`
}

/** Numbered paragraphs under a hairline each, two to a row. */
const numbered = (values: string[], size = 14) =>
  `<div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 32px; row-gap: 22px;">${values
    .map(
      (s, i) =>
        `<div style="border-top: 1px solid ${C.line}; padding-top: 14px; display: flex; gap: 16px; align-items: flex-start;"><div style="flex-shrink: 0; width: 24px; ${type(26, C.cobalt500, 600, 1)}">${i + 1}</div><div style="font-size: ${size}px; line-height: 1.5;">${rich(s)}</div></div>`,
    )
    .join('')}</div>`

function howPage(ctx: BrochureContext): string {
  const t = TCI_TEXTS[ctx.lang].how
  return inner(
    ctx,
    3,
    `${heading(t.title)}
${lead(t.lead)}
<div style="${CARD} background: ${C.tint}; flex: 1 1 auto; display: flex; align-items: center; justify-content: center;">${diagram(ctx.lang)}</div>
${numbered(t.steps)}`,
  )
}

// ---------------------------------------------------------------------------
// 4. What is covered
// ---------------------------------------------------------------------------

/** An invoice whose date has passed; a company that has stopped paying. */
const EVENT_ART = [
  `<circle cx="60" cy="60" r="46" stroke="#ffffff" stroke-opacity="0.35" stroke-width="3"></circle><path d="M60 14 A46 46 0 1 1 18 79" stroke="#ffffff" stroke-width="7" stroke-linecap="round"></path><path d="M60 34 V60 L78 72" stroke="#ffffff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"></path>`,
  `<path d="M12 28 L36 42 L56 38 L78 66 L104 98" stroke="#ff9ad2" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"></path><path d="M12 104 H108" stroke="#ffffff" stroke-opacity="0.35" stroke-width="3" stroke-linecap="round"></path><circle cx="104" cy="98" r="9" fill="#ffffff"></circle>`,
]

function coveredPage(ctx: BrochureContext): string {
  const t = TCI_TEXTS[ctx.lang].covered
  const surfaces = [`background: linear-gradient(150deg, ${C.cobalt500}, ${C.cobalt700});`, LIT]
  const events = t.events
    .map(
      (ev, i) =>
        `<div style="${CARD} ${surfaces[i % 2]} padding: 30px; display: flex; flex-direction: column; justify-content: space-between; gap: 26px; color: ${C.white};"><svg width="96" height="96" viewBox="0 0 120 120" fill="none" style="display: block;" aria-hidden="true">${EVENT_ART[i] ?? ''}</svg><div style="font-size: 17px; line-height: 1.45; letter-spacing: -0.01em;">${rich(ev)}</div></div>`,
    )
    .join('')
  return inner(
    ctx,
    4,
    `${heading(t.title)}
${lead(t.lead)}
<div style="flex: 1 1 auto; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px;">${events}</div>
<div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px;">
  <div style="${CARD} background: ${C.tintBlue}; padding: 26px 28px; display: flex; flex-direction: column; gap: 14px;">${title(t.indemnityTitle)}${t.indemnity.map((s) => P(s, 14.5)).join('')}</div>
  <div style="${CARD} border: 1px solid ${C.line}; padding: 26px 28px; display: flex; flex-direction: column; gap: 14px;">${title(t.notCoveredTitle)}${t.notCovered.map((s) => item(CROSS, C.neg, s, 14.5)).join('')}</div>
</div>
<p style="margin: 0; font-size: 13.5px; line-height: 1.5; color: ${C.muted};">${rich(t.closing)}</p>`,
  )
}

// ---------------------------------------------------------------------------
// 5. Benefits
// ---------------------------------------------------------------------------

/** Line drawings on a 48 px field, in the colour of their card. */
const BENEFIT_ART: readonly string[] = [
  '',
  // funds released against receivables
  '<ellipse cx="24" cy="12" rx="15" ry="6"></ellipse><path d="M9 12 V24 C9 27.5 16 30 24 30 C32 30 39 27.5 39 24 V12"></path><path d="M9 24 V36 C9 39.5 16 42 24 42 C32 42 39 39.5 39 36 V24"></path>',
  // watching
  '<path d="M4 24 C10 13 17 9 24 9 C31 9 38 13 44 24 C38 35 31 39 24 39 C17 39 10 35 4 24 Z"></path><circle cx="24" cy="24" r="7"></circle>',
  // growth
  '<path d="M6 38 L18 26 L27 32 L42 12"></path><path d="M31 11 L42 11 L42 22"></path>',
  // returning
  '<path d="M40 24 A16 16 0 1 1 34 11.5"></path><path d="M34 3 L35 12 L26 13"></path>',
]

const benefitIcon = (i: number, colour: string) =>
  `<svg width="44" height="44" viewBox="0 0 48 48" fill="none" stroke="${colour}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" style="display: block; flex-shrink: 0;" aria-hidden="true">${BENEFIT_ART[i] ?? ''}</svg>`

function benefitsPage(ctx: BrochureContext): string {
  const t = TCI_TEXTS[ctx.lang].benefits
  const [first, ...rest] = t.items
  const [funding, ...others] = rest
  const surfaces = [`background: ${C.tint};`, `background: ${C.tint};`, `background: ${C.ink};`]
  const cards = others
    .map((b, i) => {
      const dark = i === others.length - 1
      return `<div style="${CARD} ${surfaces[i % surfaces.length]} padding: 24px 22px; display: flex; flex-direction: column; justify-content: space-between; gap: 28px;">${benefitIcon(i + 2, dark ? C.white : C.cobalt500)}<div style="display: flex; flex-direction: column; gap: 10px;">${title(b.title, dark ? C.white : C.ink, 19)}<div style="font-size: 13.5px; line-height: 1.5; color: ${dark ? C.onDark : C.text};">${rich(b.text)}</div></div></div>`
    })
    .join('')
  return inner(
    ctx,
    5,
    `${heading(t.title)}
${
  first
    ? `<div style="${CARD} position: relative; overflow: hidden; height: 292px; flex-shrink: 0; background: linear-gradient(150deg, ${C.cobalt500}, ${C.cobalt700}); padding: 30px 32px; display: flex; flex-direction: column; justify-content: flex-end;"><div style="position: absolute; left: 0; right: 0; top: 18px;">${flows(PAGE_W - 2 * MARGIN, 136)}</div><div style="position: relative; display: flex; flex-direction: column; gap: 10px;">${title(first.title, C.white, 28)}<div style="max-width: 540px; font-size: 16px; line-height: 1.5; color: ${C.white};">${rich(first.text)}</div></div></div>`
    : ''
}
${funding ? `<div style="${CARD} background: ${C.tintBlue}; padding: 26px 30px; display: flex; gap: 26px; align-items: flex-start;">${benefitIcon(1, C.cobalt500)}<div style="display: flex; flex-direction: column; gap: 10px;">${title(funding.title, C.ink, 21)}<div style="font-size: 14.5px; line-height: 1.5;">${rich(funding.text)}</div></div></div>` : ''}
<div style="flex: 1 1 auto; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px;">${cards}</div>`,
    { gap: 20 },
  )
}

// ---------------------------------------------------------------------------
// 6. Credit limits
// ---------------------------------------------------------------------------

/** What a limit is, drawn: the balance a buyer owes rises with every delivery
 * and falls with every payment, under the line of the limit. */
function limitArt(): string {
  const w = 622
  const line = 22
  const base = 124
  const heights = [26, 46, 68, 56, 80, 94, 72, 50, 70, 90, 78, 98, 64, 82, 54, 38]
  const step = w / heights.length
  const bars = heights
    .map(
      (h, i) =>
        `<rect x="${(i * step + 5).toFixed(1)}" y="${base - h}" width="${(step - 10).toFixed(1)}" height="${h}" rx="7" fill="${C.cobalt400}" fill-opacity="${(0.4 + h / 200).toFixed(2)}"></rect>`,
    )
    .join('')
  return `<svg width="${w}" height="126" viewBox="0 0 ${w} 126" fill="none" style="display: block;" aria-hidden="true">${bars}<path d="M0 ${line} H${w}" stroke="#ff9ad2" stroke-width="3" stroke-linecap="round" stroke-dasharray="2 9"></path></svg>`
}

function limitsPage(ctx: BrochureContext): string {
  const t = TCI_TEXTS[ctx.lang].limits
  const [first = '', ...rest] = t.definition
  const steps = t.steps
    .map((s, i) => {
      const last = i === t.steps.length - 1
      return `<div style="display: flex; gap: 18px; align-items: stretch;"><div style="flex-shrink: 0; width: 30px; display: flex; flex-direction: column; align-items: center;"><div style="flex-shrink: 0; width: 30px; height: 30px; border-radius: 50%; background: ${C.tintBlue}; color: ${C.cobalt700}; display: flex; align-items: center; justify-content: center; font-size: 14px; font-weight: 700;">${i + 1}</div>${last ? '' : `<div style="flex: 1; width: 2px; margin: 4px 0; background: ${C.line};"></div>`}</div><div style="font-size: 14.5px; line-height: 1.48; padding: 4px 0 ${last ? 0 : 12}px;">${rich(s)}</div></div>`
    })
    .join('')
  return inner(
    ctx,
    6,
    `${heading(t.title)}
<div style="${CARD} ${LIT} flex: 1 1 auto; padding: 28px 30px; display: flex; flex-direction: column; justify-content: space-between; gap: 20px;"><div style="display: flex; flex-direction: column; gap: 10px;"><div style="${type(22, C.white, 600, 1.3)}">${rich(first)}</div>${rest.map((s) => `<div style="font-size: 15px; line-height: 1.5; color: ${C.onDark};">${rich(s)}</div>`).join('')}</div>${limitArt()}</div>
<div style="display: flex; flex-direction: column; gap: 14px;">${title(t.stepsTitle, C.ink, 22)}<div>${steps}</div></div>
<div style="${CARD} background: ${C.tintBlue}; padding: 22px 30px; display: grid; grid-template-columns: 190px minmax(0, 1fr); gap: 24px; align-items: center;">${title(t.dlTitle, C.cobalt800, 21)}<div style="font-size: 14.5px; line-height: 1.5;">${rich(t.dl)}</div></div>`,
    { gap: 22 },
  )
}

// ---------------------------------------------------------------------------
// 7. From request to policy
// ---------------------------------------------------------------------------

function processPage(ctx: BrochureContext): string {
  const t = TCI_TEXTS[ctx.lang].process
  const steps = t.steps
    .map(
      (s, i) =>
        `<div style="flex: 1 1 auto; border-top: 1px solid rgba(255, 255, 255, 0.22); padding: 22px 0 14px; display: grid; grid-template-columns: 84px 210px minmax(0, 1fr); gap: 16px; align-items: start;"><div style="${type(52, C.white, 600, 0.95)}">${i + 1}</div><div style="padding-top: 5px;">${title(s.title, C.white, 20)}</div><div style="padding-top: 6px; font-size: 15px; line-height: 1.55; color: ${C.onDark};">${rich(s.text)}</div></div>`,
    )
    .join('')
  return inner(ctx, 7, `${heading(t.title, true, 58)}${lead(t.lead, C.onDark)}<div style="flex: 1 1 auto; display: flex; flex-direction: column; margin-top: 12px;">${steps}</div>`, {
    dark: true,
  })
}

// ---------------------------------------------------------------------------
// 8. FAQ
// ---------------------------------------------------------------------------

function faqPage(ctx: BrochureContext): string {
  const t = TCI_TEXTS[ctx.lang].faq
  const items = t.items
    .map(
      (q) =>
        `<div style="border-top: 2px solid ${C.ink}; padding-top: 18px; display: flex; flex-direction: column; gap: 12px;">${title(q.q, C.ink, 20)}<div style="font-size: 14px; line-height: 1.58;">${rich(q.a)}</div></div>`,
    )
    .join('')
  return inner(
    ctx,
    8,
    `${heading(t.title, false, 58)}
<div style="flex: 1 1 auto; margin-top: 16px; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 36px; row-gap: 24px;">${items}</div>`,
  )
}

// ---------------------------------------------------------------------------
// 9. Contacts
// ---------------------------------------------------------------------------

function contactCard(label: string, values: string[], wide = false): string {
  return `<div style="border-radius: 18px; background: ${C.ink}; border: 1px solid rgba(255, 255, 255, 0.2); padding: 18px 22px; display: flex; flex-direction: column; gap: 6px;${wide ? ' grid-column: 1 / -1;' : ''}">${caption(label, C.onDark)}${values
    .map(
      (v, i) =>
        `<div style="${i === 0 ? type(19, C.white, 600, 1.3) : `font-size: 14px; line-height: 1.4; color: ${C.onDark};`} overflow-wrap: anywhere;">${e(v)}</div>`,
    )
    .join('')}</div>`
}

function contactsPage(ctx: BrochureContext): string {
  const t = TCI_TEXTS[ctx.lang].contacts
  const ins = ctx.data.insurer
  const cards: string[] = []
  const phone = text(ins?.phone)
  const email = text(ins?.email)
  const website = text(ins?.website)
  const address = text(ins?.address)
  if (phone) cards.push(contactCard(t.labels.phone, [phone]))
  if (email) cards.push(contactCard(t.labels.email, [email]))
  if (website) cards.push(contactCard(t.labels.website, [website]))
  if (address) cards.push(contactCard(t.labels.address, [address]))
  const contact = ctx.data.contact
  const manager = [text(contact?.name), text(contact?.phone), text(contact?.email)].filter((v): v is string => v !== null)
  if (manager.length) cards.push(contactCard(t.labels.manager, manager, cards.length % 2 === 0))
  const insurer = insurerName(ctx.data)
  return pageBox(
    `${at('left: 77px; top: 700px;', globe(860, 'contacts'))}${FADE}
<div style="position: relative; padding: 48px ${MARGIN}px 0; display: flex; justify-content: space-between; align-items: center; gap: 32px; font-size: 14px; line-height: 1.4; font-weight: 500; color: ${C.onDark};">${wordmark(true, 26)}<div style="min-width: 0; text-align: right; overflow-wrap: anywhere;">${insurer ? e(insurer) : ''}</div></div>
${body(
      `${heading(t.title, true, 58)}
<div style="max-width: 600px; display: flex; flex-direction: column; gap: 12px;">${t.paragraphs.map((p) => P(p, 16.5, C.onDark)).join('')}</div>
${cards.length ? `<div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; margin-top: 8px;">${cards.join('')}</div>` : ''}`,
      { pad: `56px ${MARGIN}px 0` },
    )}
${legalLine(ctx.lang, ctx.data, true)}`,
    { surface: LIT },
  )
}

/** The brochure's pages in print order. */
export function tciBrochurePages(ctx: BrochureContext): string[] {
  return [
    coverPage(ctx),
    whatPage(ctx),
    howPage(ctx),
    coveredPage(ctx),
    benefitsPage(ctx),
    limitsPage(ctx),
    processPage(ctx),
    faqPage(ctx),
    contactsPage(ctx),
  ]
}
