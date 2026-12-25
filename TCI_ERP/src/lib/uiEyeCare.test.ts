import { describe, expect, it } from 'vitest'

import MIGRATION from '../../supabase/migrations/0108_ui_eye_care.sql?raw'
import { colorTokens, eyeCareTokens, luminance } from '../design/palette'
import { DEFAULT_UI_EYE_CARE, UI_EYE_CARE, eyeCareShown, uiEyeCareOrDefault } from './uiTheme'

const at = (h: number) => new Date(2026, 11, 25, h, 30)

describe('eye care (0108)', () => {
  it('offers exactly what the database accepts, off by default', () => {
    expect(MIGRATION).toContain(`check (ui_eye_care in (${UI_EYE_CARE.map((v) => `'${v}'`).join(', ')}))`)
    expect(DEFAULT_UI_EYE_CARE).toBe('off')
    expect(uiEyeCareOrDefault(null)).toBe('off')
    expect(uiEyeCareOrDefault('evening')).toBe('evening')
  })

  it('switches itself on for the evening and the night, never on paper', () => {
    expect([18, 19, 23, 6, 7].map((h) => eyeCareShown('evening', at(h), false))).toEqual([false, true, true, true, false])
    expect(eyeCareShown('on', at(12), false)).toBe(true)
    expect(eyeCareShown('on', at(12), true)).toBe(false)
    expect(eyeCareShown('off', at(23), false)).toBe(false)
  })

  it('makes the page dimmer and takes blue out of it', () => {
    const page = eyeCareTokens('blue', 'light').white
    const [r, , b] = [1, 3, 5].map((i) => Number.parseInt(page.slice(i, i + 2), 16))
    expect(luminance(page)).toBeLessThan(luminance(colorTokens('blue').white))
    expect(b).toBeLessThan(r - 20)
  })
})
