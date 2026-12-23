/**
 * A screen that fails to render says so and leaves the rest of the app
 * working (components/ui/ErrorBoundary.tsx): the menu stays, another page
 * opens. The failure is a company row without its name.
 */

import { expect, test } from '@playwright/test'

import { sealNetwork } from '../support/network'
import { stubBackend } from '../support/stub'

test('a page that fails to render keeps the menu and the other pages', async ({ page, context }) => {
  await sealNetwork(context)
  await stubBackend(context, {
    lang: 'ru',
    roles: ['credit_underwriter'],
    rows: { legal_entities: [{ id: '00000000-0000-4000-8000-00000000000a', name: { broken: true } }] },
  })
  await page.goto('/entities')
  await expect(page.locator('[data-render-error]')).toBeVisible()
  await expect(page.locator('[data-render-error] button').first()).toHaveText('Повторить')
  await page.locator('aside a[href="/agenda"], nav a[href="/agenda"]').first().click()
  await expect(page).toHaveURL(/\/agenda/)
  await expect(page.locator('[data-render-error]')).toHaveCount(0)
})
