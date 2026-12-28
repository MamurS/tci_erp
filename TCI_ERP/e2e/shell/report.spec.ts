/**
 * The credit report as a document: it opens large and fitted to the window,
 * the reader's zoom works and never reaches the paper, and the A4 has no
 * clipped text.
 *
 * SHOT_DIR=… keeps screenshots and the PDFs. The network is SEALED.
 */

import { expect, test } from '@playwright/test'

import { loadFixture, replay } from '../layout/fixtures'
import { sealNetwork } from '../support/network'
import { stubBackend } from '../support/stub'

test.use({ launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined } })

const COMPANY = '0f5aed23-5628-4280-6d35-5e211fa9c15'
const DIR = process.env.SHOT_DIR

for (const c of [
  { width: 1440, height: 900, lang: 'ru' },
  { width: 1920, height: 1000, lang: 'en' },
  { width: 390, height: 844, lang: 'uz' },
] as const) {
  test(`credit report: opens large, prints A4 @${c.width} ${c.lang}`, async ({ browser }) => {
    const fixture = loadFixture('credit')!
    const context = await browser.newContext({ viewport: { width: c.width, height: c.height } })
    await sealNetwork(context)
    const recorded = replay(fixture)
    await stubBackend(context, { lang: c.lang, user: fixture.user, roles: [fixture.role], respond: (r) => recorded(r) })
    const page = await context.newPage()
    await page.goto(`/entities/${COMPANY}/report?lang=${c.lang}`)
    await expect(page.locator('[data-report-summary]')).toBeVisible({ timeout: 15_000 })
    await page.waitForLoadState('networkidle')
    if (DIR) {
      await page.screenshot({ path: `${DIR}/report-${c.width}.png` })
      await page.screenshot({ path: `${DIR}/report-full-${c.width}.png`, fullPage: true })
      await page.pdf({ path: `${DIR}/report-${c.lang}.pdf`, format: 'A4', preferCSSPageSize: true })
    }
    const sheet = page.locator('.rpt-sheet')
    const share = async () => ((await sheet.boundingBox())?.width ?? 0) / c.width
    if (c.width === 390) {
      // On a phone the blocks stack: nothing to pan sideways, letters readable.
      const wide = await page.locator('.rpt-viewport').evaluate((v) =>
        v.scrollWidth <= v.clientWidth
          ? []
          : [...v.querySelectorAll('*')]
              .filter((n) => !n.closest('.rpt-scroll') && n.getBoundingClientRect().right > v.clientWidth)
              .map((n) => `${n.tagName}.${n.getAttribute('class')}: ${n.textContent?.slice(0, 40)}`),
      )
      expect(wide).toEqual([])
    } else {
      // Fitted to the window at once: 1440 px is filled, a wide screen is large.
      if (c.width === 1440) expect(await share()).toBeGreaterThan(0.92)
      const zoom = page.locator('[data-report-zoom]')
      expect(parseInt(await zoom.innerText())).toBeGreaterThan(165)
      const fitted = await zoom.innerText()
      await page.getByRole('group').getByRole('button').first().click()
      await expect(zoom).toHaveText(c.width === 1440 ? '150%' : '175%')
      await page.getByRole('group').getByRole('button').last().click()
      await expect(zoom).toHaveText(fitted)
    }
    const spilled = await page.locator('.rpt-kf-value, .rpt-kf-sub, .rpt-grade').evaluateAll((els) =>
      els.filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => n.textContent),
    )
    expect(spilled).toEqual([])

    // Paper is A4 whatever the zoom: nothing on it is wider than its page.
    await page.emulateMedia({ media: 'print' })
    await page.setViewportSize({ width: 695, height: 1000 })
    expect(await sheet.evaluate((el) => getComputedStyle(el).zoom)).toBe('1')
    const wide = await sheet.evaluate((el) => {
      const edge = el.getBoundingClientRect().right + 1
      return [...el.querySelectorAll('*')]
        .filter((n) => n.getBoundingClientRect().right > edge)
        .map((n) => `${n.tagName}.${n.getAttribute('class')}: ${n.textContent?.slice(0, 40)}`)
    })
    expect(wide).toEqual([])

    // The company card's Overview tab is the same document.
    await page.emulateMedia({ media: 'screen' })
    await page.setViewportSize({ width: c.width, height: c.height })
    await page.goto(`/entities/${COMPANY}`)
    await expect(page.locator('.rpt-embedded [data-report-summary]')).toBeVisible({ timeout: 15_000 })
    await page.waitForLoadState('networkidle')
    if (DIR) await page.locator('.rpt-paper').screenshot({ path: `${DIR}/overview-${c.width}.png` })
    await context.close()
  })
}
