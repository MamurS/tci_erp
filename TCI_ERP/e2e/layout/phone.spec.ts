/**
 * A phone (390 × 844): the page itself never scrolls sideways. Wide content —
 * a table, a chart — scrolls inside its own box; the shell, the page header
 * and every form fit the width. Every screen the layout guard visits, on the
 * demo book and the SEALED network, in Russian (the longest labels).
 */

import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

import { sealNetwork } from '../support/network'
import { stubBackend } from '../support/stub'
import { loadFixture, replay } from './fixtures'
import type { Variant } from './fixtures'
import { DEMO_ROLES, PENDING_VARIANTS } from './screens'

const WIDTH = 390

test.use({
  viewport: { width: WIDTH, height: 844 },
  hasTouch: true,
  launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined },
})

const pending = (v: Variant) => Object.keys(PENDING_VARIANTS).find((k) => v.path.includes(k))

function variantName(v: Variant): string {
  const path = v.path.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ':id')
  return v.tab ? `${path} › tab «${v.tab.label}»` : path
}

async function settle(page: Page) {
  await page.waitForLoadState('networkidle').catch(() => undefined)
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  await page.waitForTimeout(200)
}

/** How wide the page is, and the outermost elements that stick out of it. */
async function sideways(page: Page) {
  return page.evaluate((width) => {
    const clipped = (el: Element) => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        if (getComputedStyle(p).overflowX !== 'visible') return true
      }
      return false
    }
    const out = [...document.querySelectorAll('body *')].filter((el) => {
      const r = el.getBoundingClientRect()
      return r.width > 0 && r.right > width + 1 && !clipped(el)
    })
    return {
      page: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
      culprits: out
        .filter((el) => !out.some((o) => o !== el && el.contains(o)))
        .slice(0, 6)
        .map((el) => {
          const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40)
          return `<${el.tagName.toLowerCase()} class="${(el.getAttribute('class') ?? '').slice(0, 80)}"> «${text}» ends at ${Math.round(el.getBoundingClientRect().right)} px`
        }),
    }
  }, WIDTH)
}

for (const role of DEMO_ROLES) {
  const fixture = loadFixture(role)
  if (!fixture) continue
  for (const variant of fixture.variants) {
    test(`phone: ${role} ${variantName(variant)}`, async ({ browser }) => {
      test.skip(Boolean(pending(variant)), PENDING_VARIANTS[pending(variant) ?? ''] ?? '')
      test.setTimeout(90_000)
      const context = await browser.newContext()
      const seal = await sealNetwork(context)
      await stubBackend(context, { lang: 'ru', user: fixture.user, respond: replay(fixture), sidebar: 'open' })
      const page = await context.newPage()
      try {
        await page.goto(variant.path)
        await settle(page)
        if (variant.tab) {
          await page.locator('main [role="tablist"]').nth(variant.tab.list).locator('[role="tab"]').nth(variant.tab.index).click()
          await settle(page)
        }
        if (process.env.PHONE_SHOTS) {
          const name = `${role}${variantName(variant)}`.replace(/[^\w=]+/g, '_').slice(0, 90)
          await page.screenshot({ fullPage: true, path: `${process.env.PHONE_SHOTS}/${name}${variant.tab ? variant.tab.index : ''}.png` })
        }
        const result = await sideways(page)
        expect(result.culprits, `${role} ${variantName(variant)} is ${result.page} px wide`).toEqual([])
        expect(result.page).toBeLessThanOrEqual(WIDTH)
        expect(seal.violations()).toEqual([])
      } finally {
        await context.close()
      }
    })
  }
}

test('phone: the portal menu opens every section, the language and sign-out, and closes on a choice', async ({ browser }) => {
  const fixture = loadFixture('client')
  test.skip(!fixture, 'no client fixture')
  if (!fixture) return
  const context = await browser.newContext()
  const seal = await sealNetwork(context)
  await stubBackend(context, { lang: 'ru', user: fixture.user, respond: replay(fixture), sidebar: 'open' })
  const page = await context.newPage()
  try {
    await page.goto('/portal')
    await settle(page)
    await expect(page.locator('header nav:visible')).toHaveCount(0)
    await page.getByRole('button', { name: 'Открыть меню' }).click()
    const menu = page.locator('#portal-menu')
    await expect(menu.getByRole('link')).toHaveCount(10)
    await expect(menu.getByRole('button', { name: 'Выйти' })).toBeVisible()
    expect((await sideways(page)).culprits).toEqual([])
    await menu.getByRole('link', { name: 'Кредитные лимиты' }).click()
    await expect(page).toHaveURL(/\/portal\/limits$/)
    await expect(menu).toHaveCount(0)
    // A row is a card: the head is gone and every value carries its column's name.
    const cell = page.locator('.table-stack tbody td[data-label]').nth(1)
    await expect(cell).toBeVisible()
    await expect(page.locator('.table-stack thead').first()).toBeHidden()
    expect(seal.violations()).toEqual([])
  } finally {
    await context.close()
  }
})
