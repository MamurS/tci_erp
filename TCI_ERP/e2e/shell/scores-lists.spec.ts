/**
 * The number beside a buyer's grade and under each grade of the rating form
 * (0155); the sanctions lists the service brings, with their last check (0153).
 * SEALED.
 */

import { expect, test } from '@playwright/test'
import type { Browser, Route } from '@playwright/test'

import { loadFixture, replay } from '../layout/fixtures'
import { sealNetwork } from '../support/network'
import { stubBackend } from '../support/stub'

const COMPANY = '0f5aed23-5628-4280-6d35-5e211fa9c15c'
const BANDS = [['A1', 0, 25], ['A2', 25, 30], ['A3', 30, 38], ['B1', 38, 46], ['B2', 46, 55], ['C1', 55, 65], ['C2', 65, 75], ['D1', 75, 85], ['D2', 85, 100], ['D3', 100, 100]].map(
  ([code, lower, upper]) => ({ code, label_key: `grade.${code}`, lower, upper, risk_coefficient: 1 }),
)
const list = (list_key: string, check_outcome: string, stale: boolean) => ({
  list_key, required: true, import_id: `i-${list_key}`, list_name: null, published_at: '2026-12-20', file_name: 'list.csv',
  entry_count: 6000, name_count: 9000, delisted_count: 0, imported_by: null, activated_at: '2026-12-21T02:45:00Z', stale,
  checked_at: '2026-12-29T02:45:00Z', check_outcome,
})

async function open(browser: Browser, width: number) {
  const fixture = loadFixture('credit')!
  const recorded = replay(fixture)
  const context = await browser.newContext({ viewport: { width, height: 900 } })
  const seal = await sealNetwork(context)
  await context.route('**/grade-scale', (r) => r.fulfill({ json: BANDS }))
  await stubBackend(context, {
    lang: 'ru',
    user: fixture.user,
    roles: ['credit_analyst'],
    respond: (r) => {
      if (r.resource === 'user_roles') return { json: [{ role: 'credit_analyst' }] }
      if (r.resource === 'acting_role') return { json: 'credit_analyst' }
      if (r.resource === 'held_roles') return { json: ['credit_analyst'] }
      if (r.resource === 'rating_proposal_state') return { json: { pending: null, history: [], can_propose: true } }
      if (r.resource === 'rating_scorecard_of') return { json: null }
      if (r.resource === 'rating_proposals') return { json: [] }
      if (r.resource === 'entity_beneficial_owners') return { json: [] }
      if (r.resource === 'v_sanctions_lists')
        return { json: [list('un', 'unchanged', false), list('uk', 'shrunk', true)] }
      return recorded(r)
    },
  })
  return { context, page: await context.newPage(), seal }
}

for (const width of [1440, 390]) {
  test(`number beside the grade and under every grade of the rating form @${width}`, async ({ browser }) => {
    test.skip(!loadFixture('credit'), 'no recorded fixtures')
    const { context, page, seal } = await open(browser, width)
    await page.goto('/entities')
    await expect(page.locator('[data-grade]').first()).toHaveText(/^[A-D][123] · 4\.6$/)

    await page.goto(`/entities/${COMPANY}`)
    await page.getByRole('button', { name: 'Задать рейтинг', exact: true }).click()
    const dialog = page.getByRole('dialog')
    await dialog.locator('[data-pillar]').first().locator('[data-grade-rail] label').nth(2).click()
    // Under every grade its number, on hover the numbers it covers.
    await expect(dialog.locator('[data-pillar]').first()).toContainText('A3 — Сильный')
    await expect(dialog.locator('[data-grade-rail]').first().locator('label').nth(2)).toHaveAttribute('title', /A3 — Сильный, 2\.5–3\.4/)
    const rail = dialog.locator('[data-grade-rail]').first()
    await expect(rail.locator('label').nth(9)).toHaveText('D310')
    expect(await rail.locator('label > span').evaluateAll((s) => s.filter((e) => e.scrollWidth > e.clientWidth).length)).toBe(0)
    if (process.env.SHOT_DIR) await rail.screenshot({ path: `${process.env.SHOT_DIR}/rail-${width}.png` })
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/studio-${width}.png` })
    expect(seal.violations()).toEqual([])
    await context.close()
  })
}

test('the sanctions lists say when they were checked, and are updated on request', async ({ browser }) => {
  test.skip(!loadFixture('credit'), 'no recorded fixtures')
  const { context, page, seal } = await open(browser, 1440)
  const asked: string[] = []
  await context.route('**/sanctions/run', (r: Route) => {
    asked.push(r.request().method())
    return r.fulfill({ status: 202, json: { running: asked.length < 2, lists: { un: 'unchanged' } } })
  })
  await page.goto('/sanctions?view=lists')
  await expect(page.getByText('без изменений')).toBeVisible()
  await expect(page.getByText(/сократился больше чем на десятую часть/)).toBeVisible()
  await expect(page.getByText('Требует внимания')).toBeVisible()
  await page.getByRole('button', { name: 'Обновить сейчас' }).click()
  await expect(page.getByText(/Загружаем списки у публикаторов/)).toBeVisible()
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/lists.png` })
  await expect(page.getByText(/Загружаем списки у публикаторов/)).toHaveCount(0, { timeout: 9000 })
  expect(asked).toEqual(['POST', 'GET'])
  expect(seal.violations()).toEqual([])
  await context.close()
})
