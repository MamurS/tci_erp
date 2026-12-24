/**
 * What every page of the offer document shares: the palette (the app's brand
 * tokens, src/design/tokens.css), the one face (Inter, public/kp/tci/fonts.css),
 * the A4 page box, the running header with the insurer's contacts, the page
 * number and the legal line.
 *
 * Pure string templates. Every dynamic value is escaped HERE, at the point it
 * enters the markup; the callers pass plain strings.
 *
 * Contrast. Text is ink, slate or cobalt on white and on the light tints;
 * white, or the pale blue `onDark`, on ink and cobalt. The warm glow and the
 * grade colours are light and shapes, never text.
 */

import { escapeHtml, text, type DocLang } from '../format'
import type { OfferData } from '../../model'
import { TCI_BROCHURE_VERSION, TCI_TEXTS } from './tciTexts'

export const PAGE_W = 794
export const PAGE_H = 1123
export const MARGIN = 56
export const HEADER_H = 88
/** Room kept free at the foot of a page for the page number and legal line. */
export const FOOT_H = 64
/** The same on a letter page, which has no page number: the legal line only. */
export const LETTER_FOOT_H = 40

export const C = {
  /** The near-black of the dark surfaces, and of the headings on white. */
  ink: '#0a0c1c',
  text: '#2b303b',
  muted: '#575f6a',
  cobalt400: '#5e83ff',
  cobalt500: '#3b5dff',
  cobalt600: '#2f4ce3',
  cobalt700: '#253cbf',
  cobalt800: '#1a2d99',
  cobalt900: '#0b1168',
  tint: '#f6f7fa',
  tintBlue: '#ecf2ff',
  line: '#dde2ea',
  onDark: '#d6e2ff',
  glow: '#bb3e8e',
  white: '#ffffff',
  pos: '#005830',
  posTint: '#dcf8e5',
  neg: '#9d000e',
  negTint: '#ffe9e6',
  neutralTint: '#eff2f6',
} as const

/** The grade scale A1 → D, as the app draws it. */
export const GRADE_COLOURS = ['#009d90', '#03a14a', '#739700', '#a58900', '#c37c00', '#e46600', '#fe4741'] as const

export const FONT_BODY = "'Inter Variable', Inter, 'Segoe UI', Arial, sans-serif"

export const e = escapeHtml

/** Escape a template text and set its **…** runs in bold. */
export function rich(value: string, weight = 650): string {
  return e(value).replace(/\*\*(.+?)\*\*/g, `<strong style="font-weight: ${weight};">$1</strong>`)
}

/** Large type: set tight, as the app sets its titles. */
export function type(size: number, colour: string, weight = 600, leading = 1.12): string {
  const track = size >= 40 ? -0.035 : size >= 24 ? -0.028 : -0.015
  return `font-size: ${size}px; font-weight: ${weight}; line-height: ${leading}; letter-spacing: ${track}em; color: ${colour};`
}

/** Ink lit by cobalt from the upper right and one warm glow low in the
 * corner: the dark surface of the covers, the feature cards and the contacts. */
export const LIT = `background-color: ${C.ink}; background-image: radial-gradient(46% 46% at 104% 104%, rgba(187, 62, 142, 0.62), rgba(187, 62, 142, 0) 100%), radial-gradient(82% 74% at 92% -8%, rgba(47, 76, 227, 0.95), rgba(47, 76, 227, 0) 100%);`

/** The insurer as the document names it: legal form and name, or null. */
export function insurerName(data: Pick<OfferData, 'insurer'>): string | null {
  const ins = data.insurer
  if (!ins) return null
  return [text(ins.legal_form), text(ins.legal_name)].filter(Boolean).join(' ') || null
}

/** The A4 page box. `body` is the content; the footer pieces are absolute. */
export function pageBox(content: string, opts: { surface?: string; attrs?: string } = {}): string {
  return `<div style="width: ${PAGE_W}px; height: ${PAGE_H}px; box-sizing: border-box; ${opts.surface ?? `background: ${C.white};`} position: relative; overflow: hidden; display: flex; flex-direction: column; font-family: ${FONT_BODY}; color: ${C.text};"${opts.attrs ? ` ${opts.attrs}` : ''}>${content}</div>`
}

/** The product's mark: a dot of light and the three letters. */
export function wordmark(dark: boolean, size = 17): string {
  return `<span style="display: inline-flex; align-items: center; gap: 8px; flex-shrink: 0;"><span style="width: ${Math.round(size * 0.62)}px; height: ${Math.round(size * 0.62)}px; border-radius: 50%; background: ${dark ? C.white : C.cobalt500};"></span><span style="font-size: ${size}px; font-weight: 700; letter-spacing: -0.01em; line-height: 1; color: ${dark ? C.white : C.ink};">TCI</span></span>`
}

/** The running header of every inner page and of the offer letter: the
 * product on the left, the insurer's phone and e-mail on the right (from the
 * offer's data; its name when the data has neither). */
export function headerBar(lang: DocLang, data: Pick<OfferData, 'insurer'>, dark = false): string {
  const t = TCI_TEXTS[lang].header
  const phone = text(data.insurer?.phone)
  const email = text(data.insurer?.email)
  const strong = `font-weight: 600; color: ${dark ? C.white : C.ink};`
  const lines: string[] = []
  if (phone) lines.push(`${e(t.call)} <strong style="${strong} white-space: nowrap;">${e(phone)}</strong>`)
  if (email) lines.push(`${e(t.write)} <strong style="${strong}">${e(email)}</strong>`)
  const name = insurerName(data)
  const right = lines.length ? lines.join('<br>') : name ? `<strong style="${strong}">${e(name)}</strong>` : ''
  const quiet = dark ? C.onDark : C.muted
  return `<div data-kp-header style="position: relative; height: ${HEADER_H}px; box-sizing: border-box; padding: 14px ${MARGIN}px 0; display: flex; justify-content: space-between; align-items: center; gap: 32px; flex-shrink: 0; color: ${quiet}; font-size: 12px; line-height: 1.55;">
  <div style="display: flex; align-items: center; gap: 14px; flex-shrink: 0;">${wordmark(dark)}<span style="width: 1px; height: 18px; background: ${dark ? 'rgba(255, 255, 255, 0.3)' : C.line};"></span><span style="font-weight: 500;">${e(t.label)}</span></div>
  <div style="min-width: 0; text-align: right; overflow-wrap: anywhere;">${right}</div>
</div>`
}

/** The page's content area: it takes the height between the header and the
 * foot. `data-kp-body` lets the layout test prove nothing overflows it. */
export function body(content: string, opts: { pad?: string; gap?: number; foot?: number } = {}): string {
  return `<div data-kp-body style="position: relative; flex: 1 1 auto; min-height: 0; overflow: hidden; box-sizing: border-box; padding: ${opts.pad ?? `36px ${MARGIN}px 0`}; margin-bottom: ${opts.foot ?? FOOT_H}px; display: flex; flex-direction: column; gap: ${opts.gap ?? 28}px;">${content}</div>`
}

/** A printed page number, bottom right (brochure pages only). */
export function pageNumber(n: number, dark = false): string {
  return `<div data-kp-page-no style="position: absolute; right: ${MARGIN}px; bottom: 22px; font-size: 13px; line-height: 1; font-weight: 600; color: ${dark ? C.white : C.ink};">${n}</div>`
}

/** The legal line at the very bottom of every page: template version,
 * insurer, the disclaimer. */
export function legalLine(lang: DocLang, data: Pick<OfferData, 'insurer'>, dark = false): string {
  const name = insurerName(data)
  const parts = [TCI_BROCHURE_VERSION, name, TCI_TEXTS[lang].legal].filter(Boolean) as string[]
  return `<div data-legal style="position: absolute; left: ${MARGIN}px; right: ${MARGIN + 56}px; bottom: 12px; font-size: 8.5px; line-height: 1.35; color: ${dark ? C.onDark : C.muted}; text-align: left;">${parts.map(e).join(' · ')}</div>`
}

/** A page heading: big, tight, in ink (or white on a dark page). */
export function heading(value: string, dark = false, size = 46): string {
  return `<h1 style="margin: 0; max-width: 640px; text-wrap: balance; ${type(size, dark ? C.white : C.ink, 600, 1.08)}">${e(value)}</h1>`
}

/** A small quiet label above a value or a group. */
export function caption(value: string, colour: string = C.muted): string {
  return `<div style="font-size: 12px; line-height: 15px; font-weight: 500; color: ${colour};">${e(value)}</div>`
}
