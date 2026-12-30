/**
 * The tariff (0120): beside the terms form it follows the typing and gives its
 * figures at a press; on the submission it answers first and shows its working
 * in a dialog; a calculation is kept with a note; admin sets the assumptions.
 * At 1440 px and on a phone. The network is SEALED.
 */

import { expect, test } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'

import { loadFixture, replay } from '../layout/fixtures'
import { sealNetwork } from '../support/network'
import { stubBackend } from '../support/stub'

test.use({ launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined } })

type Row = Record<string, unknown>
const REQUEST = '38eb2ba9-a436-4c73-334b-bc5e6be7d416'
const ASSUMPTIONS = {
  default_pct: { A1: 0.03, A2: 0.05, A3: 0.15, B1: 0.4, B2: 0.9, C1: 2, C2: 5, D1: 12, D2: 25, D3: 100, unrated: 1.5, small: 0.5 },
  usage_pct: 60, recovery_pct: 20, experience_years: 5, credibility_years: 5, safety_pct: 10, expense_pct: 15,
  acquisition_pct: 10, reinsurance_pct: 5, profit_pct: 10, minimum_rate_pct: 0.05, minimum_share_pct: 80,
}

/** The database's answer for a rate: 0.4 recommended, 0.3 break-even. */
const quote = (rate: number) => ({
  currency: 'USD', missing: [], offered_rate: rate, technical_rate: 0.4, break_even_rate: 0.3,
  verdict: rate >= 0.4 ? 'enough' : rate >= 0.3 ? 'thin' : 'short',
  technical_premium: 24000, offered_premium: 60000 * rate, minimum_premium: 19200, loss_ratio_pct: 20 / rate,
  parts: { loss: 0.2, safety: 0.02, reinsurance: 0.02, expenses: 0.08, acquisition: 0.04, profit: 0.04, floor: 0 },
  model: { turnover: 6000000, days: 90, outstanding: 1479452, named_debt: 60000, capped: false, small_debt: 1419452,
    small_expected: 6388, small_default_pct: 0.5, small_uncovered: false, claims_expected: 1.2, net: 12000, rate: 0.2 },
  experience: { policies: 1, years: 2, covered_turnover: 900000, incurred: 0, rate: 0, weight_pct: 12, rates_missing: 0 },
  buyers: [
    { entity_id: null, name: 'DEMO Hamburg Metallhandelsgesellschaft und Partner GmbH', grade: 'A3', status: 'approved', limit: 100000, loading_pct: 0, default_pct: 0.15, expected: 81 },
    { entity_id: null, name: 'DEMO Kyiv Agro Trade LLC', grade: 'unrated', status: 'declined', limit: null, loading_pct: 0, default_pct: 1.5, expected: null },
  ],
})

async function open(browser: Browser, width: number, role: 'commercial_underwriter' | 'sales' | 'admin') {
  const fixture = loadFixture('sales')!
  const recorded = replay(fixture)
  const sent: { to: string; body: Row }[] = []
  const context = await browser.newContext({ viewport: { width, height: 900 } })
  const seal = await sealNetwork(context)
  await stubBackend(context, {
    lang: 'ru',
    user: fixture.user,
    respond: (r) => {
      const body = JSON.parse(r.body || '{}') as Row
      if (r.resource === 'user_roles') return { json: [{ role }] }
      if (r.resource === 'acting_role') return { json: role }
      if (/^(current_user_roles|held_roles)$/.test(r.resource)) return { json: [role] }
      if (r.resource === 'tariff_quote') return { json: quote(Number((body.p_terms as Row).premium_rate_pct)) }
      if (r.resource === 'tariff_calculations')
        return { json: [{ id: 'k1', occasion: 'review_finished', note: null, offered_rate: 0.2, technical_rate: 0.4, verdict: 'short', created_at: '2026-12-01T08:00:00Z' }] }
      if (/^(keep_tariff|set_tariff_assumptions)$/.test(r.resource)) {
        sent.push({ to: r.resource, body })
        return { json: null }
      }
      if (r.resource === 'workflow_settings') {
        const reply = recorded(r)
        const row = { ...((Array.isArray(reply?.json) ? reply.json[0] : reply?.json) as Row), tariff_assumptions: ASSUMPTIONS }
        return { json: r.single ? row : [row] }
      }
      const reply = recorded(r)
      if (r.resource !== 'insurance_requests' || !reply) return reply
      const patch = (x: unknown) => ({ ...(x as Row), status: 'commercial_review' })
      return { ...reply, json: Array.isArray(reply.json) ? reply.json.map(patch) : patch(reply.json) }
    },
  })
  const page = await context.newPage()
  return { page, sent, done: async () => { expect(seal.violations()).toEqual([]); await context.close() } }
}

const fits = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)

for (const width of [1440, 390]) {
  test(`the rate is judged while it is typed, and taken at a press @${width}`, async ({ browser }) => {
    const { page, done } = await open(browser, width, 'commercial_underwriter')
    await page.goto(`/requests/${REQUEST}`)
    await page.getByRole('button', { name: 'Изменить условия' }).click()
    const dialog = page.getByRole('dialog')
    const reading = dialog.locator('[data-tariff-reading]')
    const rate = dialog.getByRole('textbox', { name: 'Ставка премии' })
    await rate.fill('0.04')
    await expect(reading).toContainText('Ниже затрат')
    await rate.fill('0.35')
    await expect(reading).toContainText('Без нужной прибыли')
    await reading.getByRole('button', { name: 'Взять ставку 0.40%' }).click()
    await expect(rate).toHaveValue('0.4')
    await expect(reading).toContainText('Достаточно')
    await expect(reading.getByRole('button', { name: /Взять ставку/ })).toHaveCount(0)
    await reading.getByRole('button', { name: /Взять мин. премию/ }).click()
    await expect(dialog.getByRole('textbox', { name: 'Минимальная премия' })).toHaveValue('19,200')
    await fits(page)
    await done()
  })

  test(`the submission says what the cover should cost, and why @${width}`, async ({ browser }) => {
    const { page, sent, done } = await open(browser, width, 'commercial_underwriter')
    await page.goto(`/requests/${REQUEST}`)
    const card = page.locator('[data-tariff]')
    await expect(card.locator('[data-technical-rate]')).toHaveText('0.40%')
    await expect(card.locator('[data-rate-parts]')).toContainText('Перестрахование')
    await expect(card.locator('[data-tariff-kept]')).toContainText('Конец коммерческого рассмотрения')
    await fits(page)
    await card.getByRole('button', { name: 'Как посчитано' }).click()
    const how = page.getByRole('dialog')
    await expect(how).toContainText('DEMO Hamburg Metallhandelsgesellschaft')
    await expect(how).toContainText('Отказ')
    await expect(how).toContainText('1 байер не учтён')
    await fits(page)
    await page.keyboard.press('Escape')
    await card.getByRole('button', { name: 'Сохранить расчёт' }).click()
    await page.getByRole('dialog').getByRole('textbox').fill('Рынок даёт меньше')
    await page.getByRole('dialog').getByRole('button', { name: 'Сохранить', exact: true }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(sent).toEqual([{ to: 'keep_tariff', body: { p_submission: REQUEST, p_policy: null, p_note: 'Рынок даёт меньше' } }])
    await done()
  })

  test(`admin sets the assumptions, and a wrong one is not sent @${width}`, async ({ browser }) => {
    const { page, sent, done } = await open(browser, width, 'admin')
    await page.goto('/admin?tab=tariff')
    const save = page.getByRole('button', { name: 'Сохранить', exact: true })
    await expect(page.getByRole('textbox', { name: 'A1 %', exact: true })).toHaveValue('0.03')
    await page.getByRole('textbox', { name: 'A1 %', exact: true }).fill('0.5')
    await expect(page.getByText('Проверьте цифры')).toBeVisible()
    await expect(save).toBeDisabled()
    await page.getByRole('textbox', { name: 'A1 %', exact: true }).fill('0.04')
    await save.click()
    await expect.poll(() => sent.length).toBe(1)
    expect(sent[0]!.body).toMatchObject({ p_assumptions: { default_pct: { A1: 0.04, small: 0.5 }, profit_pct: 10 } })
    await fits(page)
    await done()
  })
}

test('sales reads the calculation and does not keep one', async ({ browser }) => {
  const { page, done } = await open(browser, 1440, 'sales')
  await page.goto(`/requests/${REQUEST}`)
  await expect(page.locator('[data-technical-rate]')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Сохранить расчёт' })).toHaveCount(0)
  await done()
})
