import { describe, expect, it } from 'vitest'

import { DOCK_FROM_REM, dockWidth } from './dock'

describe('a decision beside the page', () => {
  it('leaves the page room on every window that docks', () => {
    for (const windowRem of [DOCK_FROM_REM, 80, 94.5, 120, 160]) {
      for (const chosen of [null, 5, 40, 500]) {
        const width = dockWidth(chosen, windowRem)
        expect(width).toBeGreaterThanOrEqual(26)
        expect(windowRem - width).toBeGreaterThanOrEqual(36)
      }
    }
  })

  it('keeps the width the person dragged it to', () => {
    expect(dockWidth(41, 120)).toBe(41)
    expect(dockWidth(null, 120)).toBe(34)
  })
})
