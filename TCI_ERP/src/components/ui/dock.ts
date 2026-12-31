/**
 * Decisions beside the page (owner, 2026-12-31): on a wide window a decision
 * form stands at the right edge and the page moves over, still alive — its
 * tabs, tables and links work while the form is filled in. `Modal beside`
 * is the only thing that docks; one form at a time.
 *
 * The page gives the room up on <body> (`--dock-w`, index.css), which is the
 * container the breakpoints measure, so its layout answers the narrower page
 * by itself. Below DOCK_FROM_REM there is no room for two: the same form is
 * the ordinary dialog.
 */

import { useSyncExternalStore } from 'react'

import { rootRem } from './splitWidth'

/** The narrowest window, in rem (so it follows the zoom), with room for both. */
export const DOCK_FROM_REM = 72
/** Below this the pinned menu steps aside while a form is docked. */
export const DOCK_MENU_FROM_REM = 112

const MIN_REM = 26
const DEFAULT_REM = 34
/** What the page keeps at least. */
const PAGE_REM = 36

const WIDTH_KEY = 'tci-erp-dock:width'
const FULL_KEY = 'tci-erp-dock:full'

/** The form's width: what the person dragged it to, inside what the window
 * allows. */
export function dockWidth(chosen: number | null, windowRem: number): number {
  const max = Math.max(MIN_REM, Math.min(windowRem * 0.6, windowRem - PAGE_REM))
  return Math.min(Math.max(chosen ?? Math.min(DEFAULT_REM, windowRem * 0.38), MIN_REM), max)
}

interface DockState {
  windowRem: number
  /** The form docked now: there is room for one, a second is a dialog. */
  owner: string | null
  /** Ordinary dialogs open now: nothing docks under one of them. */
  modals: readonly string[]
  chosen: number | null
  /** The person prefers the whole window for these forms. */
  full: boolean
}

function read<T>(key: string, parse: (raw: string) => T | null): T | null {
  try {
    const raw = window.localStorage.getItem(key)
    return raw === null ? null : parse(raw)
  } catch {
    return null
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, value)
  } catch {
    // storage unavailable: the choice lasts for this page only
  }
}

const measure = () => (typeof window === 'undefined' ? 0 : window.innerWidth / rootRem())

let state: DockState = {
  windowRem: measure(),
  owner: null,
  modals: [],
  chosen:
    typeof window === 'undefined'
      ? null
      : read(WIDTH_KEY, (raw) => (Number.parseFloat(raw) > 0 ? Number.parseFloat(raw) : null)),
  full: typeof window !== 'undefined' && read(FULL_KEY, (raw) => raw === '1') === true,
}
const listeners = new Set<() => void>()

function set(patch: Partial<DockState>) {
  const next = { ...state, ...patch }
  if ((Object.keys(next) as (keyof DockState)[]).every((k) => next[k] === state[k])) return
  state = next
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) window.addEventListener('resize', remeasure)
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) window.removeEventListener('resize', remeasure)
  }
}

/** The window, or the zoom, changed. */
export function remeasure() {
  set({ windowRem: measure() })
}

export function useDock() {
  const s = useSyncExternalStore(subscribe, () => state, () => state)
  return { ...s, open: s.owner !== null, possible: s.windowRem >= DOCK_FROM_REM, width: dockWidth(s.chosen, s.windowRem) }
}

export function setDockWidth(rem: number | null) {
  const width = rem === null ? null : dockWidth(rem, state.windowRem)
  write(WIDTH_KEY, width === null ? null : width.toFixed(2))
  set({ chosen: width })
}

export function setDockFull(full: boolean) {
  write(FULL_KEY, full ? '1' : null)
  set({ full })
}

/** The dialogs on screen, told by Modal. */
export function noteModals(ids: readonly string[]) {
  set({ modals: [...ids] })
}

/** Whether the form `id` may stand beside the page: there is room for one,
 * and never under a dialog that is open already. */
export function mayStandBeside(id: string, now: Pick<DockState, 'owner' | 'modals'>): boolean {
  return now.owner === id || (now.owner === null && now.modals.every((m) => m === id))
}

/** The page makes room, or takes it back. */
export function holdDock(owner: string, width: number | null) {
  const root = document.documentElement
  if (width === null) {
    root.style.removeProperty('--dock-w')
    root.removeAttribute('data-dock')
  } else {
    root.style.setProperty('--dock-w', `${width}rem`)
    root.setAttribute('data-dock', '')
  }
  set({ owner: width === null ? null : owner })
}
