import { describe, expect, it } from 'vitest'

import { edited, put } from './urlParams'

const SOURCES = import.meta.glob('../**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

describe('changing the address', () => {
  it('changes one parameter and keeps the rest', () => {
    expect(edited('?view=queue&q=cotton', (p) => put(p, 'filter', 'c')).toString()).toBe('view=queue&q=cotton&filter=c')
    expect(edited('?view=queue&filter=c', (p) => put(p, 'filter', null)).toString()).toBe('view=queue')
    expect(edited('?q=a', (p) => put(p, 'q', '')).toString()).toBe('')
  })

  // The last render's copy undoes a press made before the next render.
  it('never starts from the last render’s copy', () => {
    const stale = /set(Search)?Params\(\s*\(|new URLSearchParams\((params|searchParams|prev|current|now)\)|set(Search)?Params\(next\b/
    const found = Object.entries(SOURCES)
      .filter(([path, text]) => !/\.test\.tsx?$|\/urlParams\.ts$/.test(path) && stale.test(text))
      .map(([path]) => path)
    expect(found).toEqual([])
  })
})
