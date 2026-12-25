/**
 * «Кредитные рейтинги» (0122): the credit analyst's section — its four views,
 * the way to the rating form of any buyer; and the admin switch that joins the
 * underwriting jobs into one workspace. At 1440 px and on a phone. SEALED.
 */

import { expect, test } from '@playwright/test'
import type { Browser } from '@playwright/test'

import { loadFixture, replay } from '../layout/fixtures'
import { sealNetwork } from '../support/network'
import { stubBackend } from '../support/stub'

type Row = Record<string, unknown>
const BUYER = '00000000-0000-4000-8000-000000000001'
const RATED = [
  { entity_id: BUYER, buyer_name: 'DEMO Orient Textile', buyer_country: 'UZ', assessment_id: 'a1', grade: 'B1', engine_grade: 'B2', source: 'engine', score: 40, rated_at: '2026-12-01T08:00:00Z', confirmed_at: null, group_capped: false, limits_in_force: 2 },
  { entity_id: '00000000-0000-4000-8000-000000000002', buyer_name: 'DEMO Silk Road Foods', buyer_country: 'KZ', assessment_id: 'a2', grade: 'A2', engine_grade: null, source: 'manual', score: null, rated_at: '2026-11-01T08:00:00Z', confirmed_at: '2026-11-02T08:00:00Z', group_capped: false, limits_in_force: 1 },
]
const ADTS = [
  { id: 'd1', entity_id: BUYER, buyer_name: 'DEMO Orient Textile', buyer_country: 'UZ', status: 'active', max_amount: 50000, currency_code: 'USD', total_count: 3, used: 1, grade_band: 'B', suspended_reason: null, set_at: '2026-12-01T08:00:00Z', grade: 'B1' },
  { id: 'd2', entity_id: BUYER, buyer_name: 'DEMO Volga Steel', buyer_country: 'KZ', status: 'suspended', max_amount: 90000, currency_code: 'EUR', total_count: 2, used: 0, grade_band: 'B', suspended_reason: 'downgrade', set_at: '2026-11-01T08:00:00Z', grade: 'C1' },
]
const USERS = [
  { user_id: 'u1', email: 'one@demo.invalid', full_name: 'Demo One', roles: ['credit_underwriter'] },
  { user_id: 'u2', email: 'two@demo.invalid', full_name: 'Demo Two', roles: ['sales'] },
].map((u) => ({ ...u, disabled: false, created_at: '2026-01-01', last_sign_in_at: null, must_change_password: false }))

async function open(browser: Browser, width: number, held: string[], acting: string, grouping: string) {
  const fixture = loadFixture('credit')!
  const recorded = replay(fixture)
  const sent: Row[] = []
  let now = grouping
  const context = await browser.newContext({ viewport: { width, height: 900 } })
  const seal = await sealNetwork(context)
  await stubBackend(context, {
    lang: 'ru',
    user: fixture.user,
    respond: (r) => {
      if (r.resource === 'user_roles') return { json: held.map((role) => ({ role })) }
      if (r.resource === 'acting_role') return { json: acting }
      if (r.resource === 'held_roles') return { json: held }
      if (r.resource === 'role_grouping') return { json: now }
      if (r.resource === 'set_role_grouping') {
        const body = JSON.parse(r.body || '{}') as Row
        sent.push(body)
        now = String(body.p_grouping)
        return { json: { grouping: now, roles_added: 2 } }
      }
      if (r.resource === 'v_current_ratings') return { json: RATED }
      if (r.resource === 'v_live_adts') return { json: ADTS }
      if (r.resource === 'v_admin_users') return { json: USERS }
      return recorded(r)
    },
  })
  const page = await context.newPage()
  return { context, page, sent, seal }
}

for (const width of [1440, 390]) {
  test(`the analyst rates and sets thresholds at ${width}`, async ({ browser }) => {
    test.skip(!loadFixture('credit'), 'no recorded fixtures')
    const { context, page, seal } = await open(browser, width, ['credit_analyst'], 'credit_analyst', 'separate')
    await page.goto('/limits?view=ratings')
    await expect(page).toHaveURL(/\/ratings$/)
    await expect(page.getByRole('heading', { name: 'Кредитные рейтинги' })).toBeVisible()

    await page.getByRole('tab', { name: /Все рейтинги/ }).click()
    await expect(page.getByText('DEMO Silk Road Foods')).toBeVisible()
    await expect(page.getByText('Не подтверждён', { exact: true })).toBeVisible()

    await page.getByRole('tab', { name: /^ADT/ }).click()
    // The threshold that stopped working stands first.
    await expect(page.locator('tbody tr').first()).toContainText('DEMO Volga Steel')
    await expect(page.locator('tbody tr').first()).toContainText('Приостановлен')
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(wide).toBeLessThanOrEqual(1)

    await page.getByRole('button', { name: 'Установить рейтинг' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('button', { name: 'Продолжить' })).toBeDisabled()
    await dialog.getByRole('combobox').fill('Ltd.')
    await page.getByRole('option').first().click()
    await dialog.getByRole('button', { name: 'Продолжить' }).click()
    await expect(page).toHaveURL(/\/entities\/[^/]+\?tab=rating/)
    expect(seal.violations()).toEqual([])
    await context.close()
  })
}

test('the underwriter keeps the limits and has no ratings section', async ({ browser }) => {
  test.skip(!loadFixture('credit'), 'no recorded fixtures')
  const { context, page } = await open(browser, 1440, ['credit_underwriter'], 'credit_underwriter', 'separate')
  await page.goto('/limits')
  await expect(page.getByRole('tab', { name: /Очередь решений/ })).toBeVisible()
  await expect(page.locator('nav').getByRole('link', { name: 'Кредитные рейтинги' })).toHaveCount(0)
  await context.close()
})

test('joined roles work in one workspace', async ({ browser }) => {
  test.skip(!loadFixture('credit'), 'no recorded fixtures')
  const { context, page } = await open(
    browser, 1440, ['commercial_underwriter', 'credit_underwriter', 'credit_analyst'], 'credit_underwriter', 'underwriting',
  )
  await page.goto('/')
  await expect(page.getByText('Андеррайтинг', { exact: true }).first()).toBeVisible()
  for (const name of ['Кредитные рейтинги', 'Кредитные лимиты', 'Полисы']) {
    await expect(page.getByRole('link', { name: new RegExp(`^${name}`) }).first()).toBeVisible()
  }
  await expect(page.getByText('Заявки к решению')).toBeVisible()
  await expect(page.getByText('Рейтинги к работе')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'На коммерческом рассмотрении' })).toBeVisible()
  await context.close()
})

for (const width of [1440, 390]) {
  test(`admin joins the roles and completes a person at ${width}`, async ({ browser }) => {
    test.skip(!loadFixture('credit'), 'no recorded fixtures')
    const { context, page, sent } = await open(browser, width, ['admin'], 'admin', 'separate')
    await page.goto('/admin?tab=users')
    const card = page.getByTestId('role-grouping')
    await card.getByText('Весь андеррайтинг объединён').click()
    const dialog = page.getByRole('dialog')
    // Only people already doing one of the jobs are offered.
    await expect(dialog.getByText('Demo Two')).toHaveCount(0)
    await dialog.getByText('Demo One').click()
    await dialog.getByRole('button', { name: 'Объединить' }).click()
    await expect(dialog).toHaveCount(0)
    expect(sent).toEqual([{ p_grouping: 'underwriting', p_people: ['u1'] }])
    await expect(card.getByRole('radio', { name: /Весь андеррайтинг/ })).toBeChecked()
    await context.close()
  })
}
