/**
 * Nothing on a screen is cut (owner, 2026-12-24: the names in the selects of
 * Admin › Risks had lost their lower half, and buttons left their cards):
 *
 * - a select, a field or a button is as tall and as wide as its text needs;
 * - a table's words fit their column heads;
 * - the page itself never scrolls sideways.
 *
 * Every recorded screen, in Russian — the widest of the three languages on
 * most screens — at 1366 px, the width of a common office laptop. Same demo
 * book and SEALED network as layout.spec.ts.
 */

import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

import { sealNetwork } from '../support/network'
import { stubBackend } from '../support/stub'
import { loadFixture, replay } from './fixtures'
import type { Variant } from './fixtures'
import { DEMO_ROLES, PENDING_VARIANTS } from './screens'

test.use({
  viewport: { width: 1366, height: 768 },
  launchOptions: {
    executablePath: process.env.PW_CHROMIUM_PATH || undefined,
    ignoreDefaultArgs: ['--hide-scrollbars'],
  },
})

const pending = (v: Variant) => Object.keys(PENDING_VARIANTS).find((k) => v.path.includes(k))

function variantName(v: Variant): string {
  const path = v.path.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ':id')
  return v.tab ? `${path} › tab «${v.tab.label}»` : path
}

async function settle(page: Page) {
  await page.waitForLoadState('networkidle').catch(() => undefined)
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  await page.waitForTimeout(250)
}

const cutThings = (page: Page) =>
  page.evaluate(() => {
    const out: string[] = []
    const ctx = document.createElement('canvas').getContext('2d')!
    const shown = (el: Element) => {
      const r = el.getBoundingClientRect()
      return r.width > 1 && r.height > 1 && getComputedStyle(el).visibility !== 'hidden'
    }
    const width = (text: string, c: CSSStyleDeclaration) => {
      ctx.font = `${c.fontWeight} ${c.fontSize} ${c.fontFamily}`
      return ctx.measureText(text).width
    }
    const room = (el: Element, c: CSSStyleDeclaration) => ({
      w: el.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight),
      h: el.clientHeight - parseFloat(c.paddingTop) - parseFloat(c.paddingBottom),
    })
    for (const el of document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('select, input:not([type=checkbox], [type=radio], [type=file], [type=range], [type=hidden])')) {
      if (!shown(el)) continue
      const c = getComputedStyle(el)
      const text = el instanceof HTMLSelectElement ? (el.selectedOptions[0]?.text ?? '') : el.value
      const r = room(el, c)
      if (r.h < parseFloat(c.fontSize) * 1.2) out.push(`${el.tagName} «${text}»: ${r.h.toFixed(0)} px high for its text`)
      if (r.w < 0 || (el instanceof HTMLInputElement && text && width(text, c) > r.w + 1)) out.push(`${el.tagName} «${text}»: ${r.w.toFixed(0)} px wide`)
    }
    for (const el of document.querySelectorAll<HTMLElement>('main button')) {
      if (shown(el) && (el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + 2) && !el.querySelector('.truncate') && getComputedStyle(el).overflow !== 'visible')
        out.push(`button «${el.innerText.trim().slice(0, 40)}» is cut`)
    }
    for (const el of document.querySelectorAll<HTMLElement>('main th')) {
      if (!shown(el) || el.querySelector('.sr-only, button')) continue
      const c = getComputedStyle(el)
      for (const word of el.innerText.split(/[\s-]+/)) if (width(word, c) > room(el, c).w + 1) out.push(`column head «${word}» is wider than its column`)
    }
    const page = document.scrollingElement!
    if (page.scrollWidth > page.clientWidth + 1) out.push(`the page scrolls sideways: ${page.scrollWidth} of ${page.clientWidth}`)
    return [...new Set(out)]
  })

for (const role of DEMO_ROLES) {
  const fixture = loadFixture(role)
  if (!fixture) continue
  for (const variant of fixture.variants) {
    test(`nothing is cut: ${role} ${variantName(variant)}`, async ({ browser }) => {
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
        expect(await cutThings(page), `${role} ${variantName(variant)}`).toEqual([])
        expect(seal.violations()).toEqual([])
      } finally {
        await context.close()
      }
    })
  }
}
