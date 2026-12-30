/**
 * A page's file that the browser holds in a wrong copy (an HTML page kept
 * under its name while a deploy was spreading) heals by itself; one that stays
 * broken says so, and «Повторить» fetches it again. Sealed.
 */

import { expect, test } from '@playwright/test'
import type { Browser } from '@playwright/test'

import { sealNetwork } from '../support/network'
import { stubBackend } from '../support/stub'

const FILE = /DashboardPage[^/]*\.(js|tsx)/

async function open(browser: Browser, answers: (n: number, past: boolean) => boolean) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await sealNetwork(context)
  await stubBackend(context, { lang: 'ru', roles: ['credit_underwriter'] })
  let past = false
  let asked = 0
  await context.route(FILE, async (route) => {
    // The page's own loading asks for a script; only the mending fetches it.
    if (route.request().resourceType() === 'fetch') past = true
    asked++
    if (answers(asked, past)) await route.continue()
    else await route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html>' })
  })
  const page = await context.newPage()
  await page.goto('/')
  return { context, page, wasRefetched: () => past }
}

test('a wrong copy of a page’s file is fetched again by itself', async ({ browser }) => {
  const { context, page, wasRefetched } = await open(browser, (_, past) => past)
  await expect(page.locator('[data-hero]')).toBeVisible()
  await expect(page.locator('[data-render-error]')).toHaveCount(0)
  expect(wasRefetched()).toBe(true)
  await context.close()
})

test('one that stays broken is said, and trying again fetches it', async ({ browser }) => {
  let mended = false
  const { context, page } = await open(browser, () => mended)
  await expect(page.locator('[data-render-error]')).toBeVisible()
  mended = true
  await page.getByRole('button', { name: 'Повторить' }).click()
  await expect(page.locator('[data-hero]')).toBeVisible()
  await context.close()
})
