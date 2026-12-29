/**
 * The automatic sign-out (0150): a warning a minute before, one button to
 * stay, the reason on the sign-in page, and each person's own time within the
 * maximum. The network is SEALED; the clock is the test's.
 */

import { expect, test } from '@playwright/test'
import type { Browser } from '@playwright/test'

import { sealNetwork } from '../support/network'
import { stubBackend } from '../support/stub'

test.use({ launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined } })

type Row = Record<string, unknown>

async function open(browser: Browser, width: number, role: string, path: string, limits: Row = { minutes: 15, own: null, max: 15 }) {
  const context = await browser.newContext({ viewport: { width, height: width > 500 ? 900 : 844 } })
  await sealNetwork(context)
  const sent: { resource: string; body: Row }[] = []
  await stubBackend(context, {
    lang: 'ru', roles: [role],
    respond: (r) => {
      if (r.method !== 'GET' && r.resource !== 'my_idle_logout') sent.push({ resource: r.resource, body: JSON.parse(r.body || '{}') as Row })
      if (r.resource === 'user_profiles' && r.method === 'PATCH') limits = { ...limits, own: 10, minutes: 10 }
      if (r.resource === 'my_idle_logout' || r.resource === 'note_activity') return { json: limits }
      return undefined
    },
  })
  const page = await context.newPage()
  await page.clock.install()
  await page.goto(path)
  return { context, page, sent }
}
const shot = async (page: import('@playwright/test').Page, name: string) => {
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/idle-${name}.png` })
}

for (const [width, role, path] of [[1440, 'sales', '/entities'], [390, 'client', '/portal']] as const)
  test(`${role} at ${width}: warned, stays, and is signed out when nobody answers`, async ({ browser }) => {
    const { context, page, sent } = await open(browser, width, role, path)
    await expect(page.getByRole('heading').first()).toBeVisible()
    await expect.poll(() => sent.filter((s) => s.resource === 'note_activity').length).toBeGreaterThan(0)
    const dialog = page.getByRole('dialog', { name: 'Вы ещё здесь?' })

    await page.clock.runFor('13:30')
    await expect(dialog).toHaveCount(0)
    await page.clock.runFor('00:50')
    await expect(dialog).toBeVisible()
    await expect(dialog.locator('[data-idle-seconds]')).toContainText(/Выход через \d+ секунд/)
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    await shot(page, `warning-${width}`)
    // A nudged mouse is not an answer; the button is.
    await page.mouse.move(5, 5)
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Остаться' }).click()
    await expect(dialog).toHaveCount(0)
    await page.clock.runFor('10:00')
    await expect(dialog).toHaveCount(0)

    await page.clock.runFor('05:30')
    await expect(page.getByText('Вы вышли автоматически: долго не было действий. Войдите снова.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Войти' })).toBeVisible()
    await shot(page, `ended-${width}`)
    await context.close()
  })

test('work keeps the window open', async ({ browser }) => {
  const { context, page } = await open(browser, 1440, 'sales', '/entities')
  await expect(page.getByRole('heading').first()).toBeVisible()
  for (let i = 0; i < 3; i++) {
    await page.clock.runFor('10:00')
    await page.keyboard.press('Shift')
  }
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page).toHaveURL(/entities/)
  await context.close()
})

for (const width of [1440, 390])
  test(`${width}: a person chooses less than the maximum, never more`, async ({ browser }) => {
    const { context, page, sent } = await open(browser, width, 'sales', '/account', { minutes: 30, own: null, max: 30 })
    const select = page.getByLabel('Выходить, если нет действий')
    await expect(select.locator('option')).toHaveText(['Как для всех: 30 минут', '5 минут', '10 минут', '15 минут', '20 минут'])
    await select.selectOption('10')
    await expect.poll(() => sent.find((s) => s.resource === 'user_profiles')?.body).toEqual({ idle_logout_minutes: 10 })
    await expect(page.getByText(/^Сейчас: 10 минут без действий/)).toBeVisible()
    await select.scrollIntoViewIfNeeded()
    await shot(page, `account-${width}`)
    await context.close()
  })

test('admin sets the maximum for everybody', async ({ browser }) => {
  const { context, page, sent } = await open(browser, 1440, 'admin', '/admin?tab=security', { minutes: 30, own: null, max: 30 })
  const card = page.locator('[data-idle-card]')
  if (!(await card.isVisible().catch(() => false))) await page.getByRole('tab', { name: 'Безопасность' }).click()
  const save = card.getByRole('button', { name: 'Сохранить' })
  await expect(save).toBeDisabled()
  await card.getByRole('combobox').selectOption('60')
  await expect(card.getByText(/не больше 30 минут/)).toBeVisible()
  await card.getByRole('combobox').selectOption('15')
  await shot(page, 'admin')
  await save.click()
  await expect.poll(() => sent.find((s) => s.resource === 'set_idle_logout_max')?.body).toEqual({ p_minutes: 15 })
  await expect(card.getByText('Сохранено, действует для всех')).toBeVisible()
  await context.close()
})
