/**
 * The interface ZOOM (0076) and the TEXT SIZE (0081), each chosen by the
 * application from the SCREEN's size until the person sets their own — and
 * what they set holds for that screen alone (0156:
 * tci.user_profiles.ui_screens): a desktop monitor and a laptop want
 * different sizes, and setting one no longer undoes the other.
 *
 * Zoom —
 * The whole interface is sized in rem — text, spacing, column reservations —
 * so one number scales it: the root font size, in per cent of the browser's
 * own default. The breakpoints scale with it because they are container
 * queries in rem on <body> (index.css), which resolve against the ROOT font
 * size, unlike media queries: at 200 % on a 1440 px screen the layout is the
 * one a 720 px screen gets, exactly as the browser's own zoom would give,
 * and nothing is cut.
 *
 * Text size — only the type grows: the seven text tokens (tokens.css) and
 * the few boxes that are a line of text (badges, counters: the `h-text-*` /
 * `leading-text-*` utilities in index.css) are multiplied by `--ui-text`,
 * set on <html>; spacing, boxes and breakpoints stay at the zoom. Table
 * columns reserve room for their text, so the Table primitive widens them by
 * the same factor (owner, 2026-10-27: «the text at 100 % is too small, the
 * rest is right»).
 *
 * The choices are cached in the browser only so the sign-in page and the first
 * paint after a reload are already right; the server's win once they load.
 */

import { useSyncExternalStore } from 'react'

export const UI_SCALES = [100, 125, 150, 175, 200] as const
export type UiScale = (typeof UI_SCALES)[number]

/** The text sizes offered (0081 and 0156 accept exactly these). */
export const UI_TEXT_SCALES = [100, 110, 125, 140, 150] as const
export type UiTextScale = (typeof UI_TEXT_SCALES)[number]

/** What «100 %» draws on a screen, against the type tokens (owner, 2026-12-25:
 * «тексты и цифры сделать крупными»): running text 14 → 15.4 px, and 17 px at 110 %. One factor, so
 * every box and column that holds text grows with it. Paper stays at the
 * tokens. */
export const TEXT_BASE = 1.1

/** The factor of a text size on a screen (`--ui-text`). */
export function textFactor(text: UiTextScale): number {
  return Math.round(text * TEXT_BASE) / 100
}

export interface Sizes {
  scale: UiScale
  text: UiTextScale
}
/** What a person set, per screen; what is missing is automatic. */
export type ScreenSizes = Record<string, Partial<Sizes>>

/** How many screens are kept (0156). */
export const MAX_SCREENS = 20

const STORAGE_KEY = 'tci-erp-ui-screens'

/** A screen by its size in CSS pixels, however it is turned. */
export function screenKey(width: number, height: number): string {
  return `${Math.max(width, height)}x${Math.min(width, height)}`
}

/** The sizes for a screen nobody has set. A laptop is read from close by, a
 * monitor from further away; the system's own scaling (a sharp small screen
 * reports fewer pixels) is already in these numbers. A phone keeps larger
 * letters. The zoom stays at 100 % up to a 1440p monitor, or a register's
 * first rows would leave the screen. */
export function autoSizes(width: number, height: number): Sizes {
  const [long, short] = [Math.max(width, height), Math.min(width, height)]
  if (short < 600) return { scale: 100, text: 110 }
  if (long <= 1728) return { scale: 100, text: 100 }
  if (long < 2240) return { scale: 100, text: 125 }
  return { scale: 125, text: 110 }
}

export function isUiTextScale(value: unknown): value is UiTextScale {
  return typeof value === 'number' && (UI_TEXT_SCALES as readonly number[]).includes(value)
}

export function isUiScale(value: unknown): value is UiScale {
  return typeof value === 'number' && (UI_SCALES as readonly number[]).includes(value)
}

/** Stored choices, whatever is not one left out. */
export function parseScreenSizes(raw: unknown): ScreenSizes {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: ScreenSizes = {}
  for (const [key, value] of Object.entries(raw)) {
    if (!/^\d{3,5}x\d{3,5}$/.test(key) || !value || typeof value !== 'object') continue
    const { scale, text } = value as Record<string, unknown>
    const sizes = { ...(isUiScale(scale) && { scale }), ...(isUiTextScale(text) && { text }) }
    if (Object.keys(sizes).length) out[key] = sizes
  }
  return out
}

/** The choices with one changed for one screen; null goes back to automatic. */
export function withChoice(
  all: ScreenSizes,
  key: string,
  change: { scale?: UiScale | null; text?: UiTextScale | null },
): ScreenSizes {
  const { [key]: before, ...others } = all
  const next = parseScreenSizes({ [key]: { ...before, ...change } })
  const kept = Object.entries(others).slice(0, MAX_SCREENS - 1)
  return { ...Object.fromEntries(kept), ...next }
}

// ---------------------------------------------------------------------------
// The live value: one store, read by the breakpoint hooks and the picker
// ---------------------------------------------------------------------------

function thisScreen(): [number, number] {
  return typeof window === 'undefined' || !window.screen ? [1440, 900] : [window.screen.width, window.screen.height]
}

export function currentScreenKey(): string {
  return screenKey(...thisScreen())
}

let chosen: ScreenSizes = readCached()
let screenNow = currentScreenKey()
let auto: Sizes = autoSizes(...thisScreen())
let current: Sizes = { ...auto, ...chosen[screenNow] }

function readCached(): ScreenSizes {
  try {
    return parseScreenSizes(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null'))
  } catch {
    return {}
  }
}

function measure() {
  screenNow = currentScreenKey()
  auto = autoSizes(...thisScreen())
  current = { ...auto, ...chosen[screenNow] }
}

/** A print page holds the interface (zoom and text) at 100 % while it is open. */
let pinned: UiScale | null = null
const listeners = new Set<() => void>()

function paint() {
  if (typeof document === 'undefined') return
  const scale = pinned ?? current.scale
  const text = pinned === null ? textFactor(current.text) : 1
  const root = document.documentElement
  const resized = root.style.fontSize !== `${scale}%`
  root.style.fontSize = `${scale}%`
  root.dataset.uiScale = String(scale)
  root.style.setProperty('--ui-text', String(text))
  root.dataset.uiText = String(pinned === null ? current.text : 100)
  if (resized) remeasure()
}

/** Chromium keeps a container query's answer when only the root font size
 * changes, though its rem did: at 200 % the page stayed in the desktop layout
 * until the window was resized. Closing and reopening the container (<body>)
 * within one frame makes it measure again. */
function remeasure() {
  const body = document.body as HTMLElement | null
  if (!body) return
  body.style.setProperty('container-type', 'normal')
  void body.offsetWidth
  body.style.removeProperty('container-type')
}

function emit() {
  paint()
  for (const listener of listeners) listener()
}

/** Apply the person's choices (every screen's). */
export function setScreenSizes(next: ScreenSizes) {
  chosen = next
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // the page works without storage; only the first paint is affected
  }
  measure()
  emit()
}

export function screenSizes(): ScreenSizes {
  return chosen
}

/** Print routes: the A4 page is laid out at 100 % whatever the screen uses. */
export function pinUiScale(scale: UiScale | null) {
  pinned = scale
  emit()
}

export function subscribeUiScale(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useUiScaleValue(): UiScale {
  return useSyncExternalStore(subscribeUiScale, () => pinned ?? current.scale, () => 100)
}

export function useUiTextScaleValue(): UiTextScale {
  return useSyncExternalStore(
    subscribeUiScale,
    () => (pinned === null ? current.text : 100),
    () => 100,
  )
}

/** What the picker shows: the person's own choice on this screen (null =
 * automatic) and what automatic gives here. */
export function useScreenChoice(): { own: Partial<Sizes>; auto: Sizes; screen: string } {
  const own = useSyncExternalStore(subscribeUiScale, () => chosen[screenNow], () => undefined)
  const given = useSyncExternalStore(subscribeUiScale, () => auto, () => auto)
  const screen = useSyncExternalStore(subscribeUiScale, () => screenNow, () => screenNow)
  return { own: own ?? {}, auto: given, screen }
}

/** `--ui-text` as a number, for the labels an SVG chart sizes itself. */
export function useUiTextFactor(): number {
  return useSyncExternalStore(subscribeUiScale, () => (pinned === null ? textFactor(current.text) : 1), () => 1)
}

/** Paint the cached sizes before React renders (main.tsx), and again when the
 * window is moved to another screen. */
export function initUiScale() {
  measure()
  paint()
  window.addEventListener('resize', () => {
    if (currentScreenKey() === screenNow) return
    measure()
    emit()
  })
}
