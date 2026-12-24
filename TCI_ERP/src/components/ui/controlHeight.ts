/**
 * The height of a one-line control — an input, a select, a date, an amount.
 * It carries NO vertical padding: the browser centres the line by itself, and
 * padding inside a fixed height cuts the letters as soon as the text grows
 * (owner, 2026-12-24: the names in a select had lost their lower half).
 * It grows with the person's text size, never below the target size.
 * Guarded by controls.test.ts.
 */
export const CONTROL_HEIGHT = 'h-[calc(2.25rem*max(1,var(--ui-text,1)))] in-data-dialog:h-[calc(2.5rem*max(1,var(--ui-text,1)))]'
