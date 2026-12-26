/**
 * Exchange rates (0127) on Admin › «Курсы валют»: the rates in use, the chart,
 * «Обновить сейчас» and a rate typed by hand — at 1440 px and on a phone, with
 * nothing past the edge of the window. The network is SEALED.
 */

import { expect, test } from '@playwright/test'
import type { Browser } from '@playwright/test'

import { sealNetwork } from '../support/network'
import { stubBackend } from '../support/stub'

test.use({ launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined } })

type Row = Record<string, unknown>
const rate = (code: string, value: number, previous: number, source = 'cbu'): Row => ({
  code, rate: value, rate_date: '2026-12-26', source, previous, previous_date: '2026-12-25',
})
const HISTORY = Array.from({ length: 40 }, (_, i) => ({
  rate_date: new Date(Date.UTC(2026, 10, 16 + i)).toISOString().slice(0, 10), rate_to_uzs: 11900 + ((i * 37) % 300), source: 'cbu',
}))

async function open(browser: Browser, size: { width: number; height: number }, checkedAt: string | null) {
  const context = await browser.newContext({ viewport: size })
  await sealNetwork(context)
  const sent: { fn: string; body: Row }[] = []
  await stubBackend(context, {
    lang: 'ru',
    roles: ['admin'],
    respond: (r) => {
      if (r.resource === 'fx_overview')
        return { json: { checked_at: checkedAt, cbu_date: '2026-12-26', currencies: [rate('AED', 3318.12, 3296.01), rate('EUR', 13038.29, 12942.77), rate('KRW', 9.14, 9.08, 'manual'), rate('USD', 12186.46, 12106.23)] } }
      if (r.resource === 'currencies') return { json: [['AED', 'Дирхам ОАЭ'], ['EUR', 'Евро'], ['KRW', 'Южнокорейская вона'], ['USD', 'Доллар США']].map(([code, name]) => ({ code, name_en: name, name_ru: name, name_uz: name })) }
      if (r.resource === 'fx_history') return { json: HISTORY }
      if (r.resource === 'save_manual_fx_rate') {
        sent.push({ fn: r.resource, body: JSON.parse(r.body ?? '{}') as Row })
        return { json: null }
      }
      return undefined
    },
  })
  const page = await context.newPage()
  await page.goto('/admin?tab=rates')
  await expect(page.locator('tbody tr').first()).toContainText('USD')
  return { context, page, sent }
}

for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`the rates in use and a rate by hand at ${size.width} px`, async ({ browser }) => {
    const { context, page, sent } = await open(browser, size, new Date().toISOString())
    await expect(page.locator('[data-feed-state="current"]')).toBeVisible()
    await expect(page.locator('tbody tr').first()).toContainText('+0.7%')
    await page.getByRole('button', { name: /EUR/ }).click()
    await expect(page.getByRole('img', { name: /^EUR/ })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)

    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/rates-${size.width}.png`, fullPage: true })
    await page.getByRole('button', { name: 'Ввести вручную' }).click()
    const form = page.getByRole('dialog')
    await form.locator('select').selectOption('KRW')
    await form.getByLabel(/Сумов за 1 KRW/).fill('9,2')
    await form.getByRole('button', { name: 'Сохранить курс' }).click()
    await expect(form).toBeHidden()
    expect(sent[0]?.body).toMatchObject({ p_ccy: 'KRW', p_rate: 9.2 })
    await context.close()
  })
}

test('a silent feed is said, and a service that does not answer', async ({ browser }) => {
  const { context, page } = await open(browser, { width: 1440, height: 900 }, '2026-01-01T01:17:00Z')
  await expect(page.getByText('Курсы не обновлялись больше трёх дней', { exact: false })).toBeVisible()
  await context.route('**/fx/refresh', (route) => route.abort())
  await page.getByRole('button', { name: 'Обновить сейчас' }).click()
  await expect(page.getByText('Сервис аналитики не отвечает', { exact: false })).toBeVisible()

  await context.route('**/fx/refresh', (route) => route.fulfill({ json: { days: 40, failed: 0, remaining: 20 } }))
  await page.getByRole('button', { name: 'Обновить сейчас' }).click()
  await expect(page.getByText('Загружено 40 дней, осталось: 20', { exact: false })).toBeVisible()
  await context.close()
})
