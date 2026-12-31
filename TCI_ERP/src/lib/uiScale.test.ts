/** Contract test: the zooms offered are the ones 0076 accepts and the text
 * sizes the ones 0081 accepts; the breakpoints that follow the zoom are
 * container queries in rem (index.css); the text size multiplies the type
 * tokens and nothing else. */

import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import M76 from '../../supabase/migrations/0076_ui_scale.sql?raw'
import M81 from '../../supabase/migrations/0081_ui_text_scale.sql?raw'
import M156 from '../../supabase/migrations/0156_ui_screens.sql?raw'
import { renderTokensCss, TYPE_SCALE } from '../design/palette'
import {
  autoSizes,
  isUiScale,
  isUiTextScale,
  MAX_SCREENS,
  parseScreenSizes,
  screenKey,
  UI_SCALES,
  UI_TEXT_SCALES,
  withChoice,
} from './uiScale'

// Vitest serves CSS imports empty; read the files themselves.
const CSS = readFileSync(new URL('../index.css', import.meta.url), 'utf8')
const REPORT_CSS = readFileSync(new URL('../features/entities/report/report.css', import.meta.url), 'utf8')

describe('interface text size', () => {
  it('offers exactly the sizes the database accepts', () => {
    expect(M76).toContain('check (ui_scale in (100, 125, 150, 175, 200))')
    expect([...UI_SCALES]).toEqual([100, 125, 150, 175, 200])
  })

  it('offers exactly the text sizes the database accepts, per screen too', () => {
    expect(M81).toContain('check (ui_text_scale in (100, 110, 125, 140, 150))')
    expect([...UI_TEXT_SCALES]).toEqual([100, 110, 125, 140, 150])
    const listed = (sizes: readonly number[]) => sizes.map((n) => `'${n}'`).join(', ')
    expect(M156).toContain(`(v.name = 'scale' and v.size in (${listed(UI_SCALES)}))`)
    expect(M156).toContain(`(v.name = 'text' and v.size in (${listed(UI_TEXT_SCALES)}))`)
    expect(M156).toContain(`<= ${MAX_SCREENS}`)
    expect(isUiScale('125')).toBe(false)
    expect(isUiTextScale(175)).toBe(false)
  })

  it('chooses by the screen: a laptop as designed, a monitor larger, a phone with larger letters', () => {
    expect(autoSizes(1440, 900)).toEqual({ scale: 100, text: 100 }) // MacBook Air 13
    expect(autoSizes(1728, 1117)).toEqual({ scale: 100, text: 100 }) // MacBook Pro 16
    expect(autoSizes(1920, 1080)).toEqual({ scale: 100, text: 125 })
    expect(autoSizes(2560, 1440)).toEqual({ scale: 125, text: 110 })
    expect(autoSizes(390, 844)).toEqual({ scale: 100, text: 110 })
  })

  it('keeps a choice for its screen alone; automatic takes it back', () => {
    const desk = screenKey(1920, 1080)
    const laptop = screenKey(982, 1512) // turned or not, one screen
    expect(laptop).toBe('1512x982')
    let all = withChoice({}, desk, { scale: 125 })
    all = withChoice(all, desk, { text: 140 })
    all = withChoice(all, laptop, { text: 100 })
    expect(all).toEqual({ [desk]: { scale: 125, text: 140 }, [laptop]: { text: 100 } })
    expect(withChoice(all, desk, { scale: null })[desk]).toEqual({ text: 140 })
    expect(withChoice(all, laptop, { text: null })).toEqual({ [desk]: { scale: 125, text: 140 } })
    let many = {}
    for (let i = 0; i < 30; i++) many = withChoice(many, screenKey(1000 + i, 800), { scale: 100 })
    expect(Object.keys(many)).toHaveLength(MAX_SCREENS)
  })

  it('reads nothing but screens and offered sizes', () => {
    expect(parseScreenSizes(null)).toEqual({})
    expect(parseScreenSizes({ laptop: { scale: 100 }, '1440x900': { scale: 130, text: 110 }, '1920x1080': 5 })).toEqual({ '1440x900': { text: 110 } })
  })

  it('the text size multiplies every type token, and the boxes that are one line of text', () => {
    const tokens = renderTokensCss()
    for (const [name, [size, lineHeight]] of Object.entries(TYPE_SCALE)) {
      expect(tokens).toContain(`--text-${name}: calc(${size} * var(--ui-text, 1));`)
      expect(tokens).toContain(`--text-${name}--line-height: calc(${lineHeight} * var(--ui-text, 1));`)
    }
    expect(CSS).toContain('@apply text-body leading-normal')
    expect(CSS).toMatch(/@utility h-text-\* \{\s*height: calc\(--value\(integer\) \* var\(--spacing\) \* var\(--ui-text, 1\)\);/)
    expect(CSS).toMatch(/@utility leading-text-\* \{\s*line-height: calc\(--value\(integer\) \* var\(--spacing\) \* var\(--ui-text, 1\)\);/)
  })

  it('every breakpoint is a container query in rem on <body>, so it scales', () => {
    for (const [name, rem] of [['sm', 40], ['md', 48], ['lg', 64], ['xl', 80], ['2xl', 96]] as const) {
      expect(CSS).toContain(`@custom-variant ${name} (@container app (width >= ${rem}rem));`)
    }
    expect(CSS).toContain('container: app / inline-size;')
    expect(CSS).toMatch(/@media print \{\s*html \{\s*font-size: 100% !important;/)
  })

  it('no text or box is sized in px, so everything follows the size', () => {
    const sources = import.meta.glob(['../**/*.tsx', '../**/*.ts', '!../**/*.test.ts'], {
      query: '?raw',
      import: 'default',
      eager: true,
    }) as Record<string, string>
    const offenders = Object.entries(sources).flatMap(([file, text]) =>
      [...text.matchAll(/\b(?:text|size|max-w|min-w|min-h|max-h)-\[\d+(?:\.\d+)?px\]/g)].map((m) => `${file}: ${m[0]}`),
    )
    expect(offenders).toEqual([])
    // The report's own type is in rem too (its print routes hold 100 %).
    expect(REPORT_CSS).not.toMatch(/font-size:\s*\d+(?:\.\d+)?px/)
  })
})
