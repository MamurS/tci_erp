import { describe, expect, it } from 'vitest'

import HEADERS from '../../public/_headers?raw'
import { filesToRefetch, isLoadFailure } from './pageFiles'

const failed = new TypeError('Failed to fetch dynamically imported module: https://app.test/assets/DashboardPage-x1.js')

describe('files that did not load', () => {
  it('knows a failed load in every browser from an error inside a screen', () => {
    for (const m of [failed.message, 'error loading dynamically imported module: https://app.test/a.js', 'Importing a module script failed.', 'Unable to preload CSS for /assets/a.css'])
      expect(isLoadFailure(new TypeError(m)), m).toBe(true)
    expect(isLoadFailure(new TypeError("Cannot read properties of undefined (reading 'x')"))).toBe(false)
  })

  it('fetches again the app’s own files and the one named, nothing else', () => {
    const asked = ['https://app.test/assets/index-a.js', 'https://app.test/assets/index-a.js', 'https://app.test/assets/a.css', 'https://app.test/version.json', 'https://other.test/x.js']
    expect(filesToRefetch(asked, failed, 'https://app.test')).toEqual([
      'https://app.test/assets/index-a.js',
      'https://app.test/assets/a.css',
      'https://app.test/assets/DashboardPage-x1.js',
    ])
  })

  // A wrong answer kept for a year cannot be reloaded away.
  it('no file is kept without asking whether it changed', () => {
    expect(HEADERS).not.toMatch(/^\s*Cache-Control:.*immutable/im)
  })
})
