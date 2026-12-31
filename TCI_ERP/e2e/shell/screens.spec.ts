/**
 * The interface fits the screen by itself, and a size a person chooses holds
 * for that screen alone (uiScale.ts, migration 0156); the sign-in page shows
 * its picture without cutting a word. Sealed.
 */

import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

import { sealNetwork } from '../support/network'
import { stubBackend } from '../support/stub'

const LAPTOP = { width: 1512, height: 982 }
const MONITOR = { width: 1920, height: 1080 }

const sizes = (page: Page) =>
  page.evaluate(() => [document.documentElement.dataset.uiScale, document.documentElement.dataset.uiText])

test('a laptop and a monitor each get their sizes, and a choice stays on its screen', async ({ browser }) => {
  // One account, two devices: what the server holds is shared.
  let kept: Record<string, unknown> = {}
  const device = async (screen: { width: number; height: number }) => {
    const context = await browser.newContext({ viewport: { width: screen.width, height: screen.height - 120 } })
    const seal = await sealNetwork(context)
    await stubBackend(context, { lang: 'ru', roles: ['sales'], screen, uiScale: null, uiTextScale: null })
    await context.route('**/rest/v1/user_profiles*', async (route) => {
      const request = route.request()
      if (request.method() === 'PATCH' && request.postData()?.includes('ui_screens')) {
        kept = (JSON.parse(request.postData()!) as { ui_screens: Record<string, unknown> }).ui_screens
        return route.fulfill({ status: 204, body: '' })
      }
      if (request.method() === 'GET' && request.url().includes('select=ui_screens'))
        return route.fulfill({ json: request.headers()['accept']?.includes('pgrst.object') ? { ui_screens: kept } : [{ ui_screens: kept }] })
      return route.fallback()
    })
    const page = await context.newPage()
    await page.goto('/account')
    await expect(page.getByRole('radiogroup', { name: 'Размер текста' })).toBeVisible()
    return { page, close: async () => { expect(seal.violations()).toEqual([]); await context.close() } }
  }
  const pick = (page: Page, group: string, name: string) =>
    page.getByRole('radiogroup', { name: group }).getByRole('radio', { name, exact: true }).click()

  const monitor = await device(MONITOR)
  await expect.poll(() => sizes(monitor.page)).toEqual(['100', '125'])
  await expect(monitor.page.getByRole('radio', { name: 'Авто · 125%' })).toBeChecked()
  await pick(monitor.page, 'Масштаб', '125%')
  await pick(monitor.page, 'Размер текста', '140%')
  await expect.poll(() => sizes(monitor.page)).toEqual(['125', '140'])
  await expect.poll(() => kept).toEqual({ '1920x1080': { scale: 125, text: 140 } })

  const laptop = await device(LAPTOP)
  await expect.poll(() => sizes(laptop.page)).toEqual(['100', '100'])
  if (process.env.SHOT_DIR) await laptop.page.locator('[data-tour="display-settings"]').last().screenshot({ path: `${process.env.SHOT_DIR}/sizes.png` })
  await pick(laptop.page, 'Размер текста', '110%')
  await expect.poll(() => kept).toEqual({ '1920x1080': { scale: 125, text: 140 }, '1512x982': { text: 110 } })

  await monitor.page.reload()
  await expect.poll(() => sizes(monitor.page)).toEqual(['125', '140'])
  await pick(monitor.page, 'Размер текста', 'Авто · 125%')
  await expect.poll(() => sizes(monitor.page)).toEqual(['125', '125'])
  await laptop.close()
  await monitor.close()
})

for (const lang of ['en', 'ru', 'uz'] as const)
  for (const viewport of [LAPTOP, MONITOR, { width: 1280, height: 640 }])
    test(`the sign-in picture leaves the words whole: ${lang} at ${viewport.width}`, async ({ browser }) => {
      const context = await browser.newContext({ viewport })
      const seal = await sealNetwork(context)
      await stubBackend(context, { lang, signedIn: false, screen: viewport, uiScale: null, uiTextScale: null })
      const page = await context.newPage()
      await page.goto('/login')
      const art = page.locator('[data-login-art]')
      await expect(art).toBeVisible()
      const words = await page.locator('h2 + p').boundingBox()
      const picture = await art.boundingBox()
      expect(words!.y + words!.height).toBeLessThanOrEqual(picture!.y + 1)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
      if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/login-${lang}-${viewport.width}.png` })
      expect(seal.violations()).toEqual([])
      await context.close()
    })
