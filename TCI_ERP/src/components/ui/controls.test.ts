/**
 * A control's height follows the text (controlHeight.ts) and it has NO
 * vertical padding: a fixed height with padding inside cut the lower half
 * off the names in every select (owner, 2026-12-24).
 */
import { describe, expect, it } from 'vitest'

import { CONTROL_HEIGHT } from './controlHeight'

const sources = import.meta.glob('./*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

describe('controls never cut their text', () => {
  it('the height grows with the text size', () => {
    expect(CONTROL_HEIGHT).toContain('var(--ui-text')
  })

  it('no control of that height has vertical padding', () => {
    const users = Object.entries(sources).filter(([, s]) => s.includes('${CONTROL_HEIGHT}'))
    expect(users.length).toBeGreaterThan(2)
    const found = users.flatMap(([file, source]) =>
      [...source.matchAll(/`[^`]*\$\{CONTROL_HEIGHT\}[^`]*`/g)]
        .filter(([c]) => /(^|\s)(p|py|pt|pb)-/.test(c))
        .map(([c]) => `${file}: ${c}`),
    )
    expect(found).toEqual([])
  })
})
