/**
 * The document's own zoom on screen. It opens fitted to the window and large
 * (owner, 2026-12-28), can be stepped, and never reaches the paper: report.css
 * applies it under `@media screen` only.
 */

/** A4 at 96 dpi, as `.rpt-sheet` is drawn at 100 %. */
export const SHEET_WIDTH = 49.6063 * 16
/** The air kept on both sides of the sheet (`.rpt-viewport`'s padding). */
const MARGINS = 48
/** Beyond this the letters are larger than anyone reads at a desk. */
export const MAX_FIT = 1.8
const STEPS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3] as const

/** Narrower than the sheet itself: the blocks stack instead of shrinking. */
export const isPhone = (width: number) => width < 760
export const PHONE_ZOOM = 1.3

export function fitZoom(width: number): number {
  return Math.min(MAX_FIT, Math.max(STEPS[0], (width - MARGINS) / SHEET_WIDTH))
}

/** The next step up or down from wherever the zoom is now. */
export function stepZoom(zoom: number, by: 1 | -1): number {
  const near = 0.01
  return by === 1
    ? (STEPS.find((s) => s > zoom + near) ?? STEPS[STEPS.length - 1])
    : ([...STEPS].reverse().find((s) => s < zoom - near) ?? STEPS[0])
}
