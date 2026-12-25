/**
 * Reserves (0117): the four views, a calculation kept for a reporting day,
 * cancelled with a reason, and the claims desk's own estimate — at 1440 px
 * and on a phone, with nothing past the edge of the window. The arguments the
 * database gets are read back. The network is SEALED.
 */

import { expect, test } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'

import { loadFixture, replay } from '../layout/fixtures'
import type { DemoRole } from '../layout/screens'
import { sealNetwork } from '../support/network'
import { stubBackend } from '../support/stub'

test.use({ launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined } })

type Row = Record<string, unknown>
const WIDTHS = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const

const line = (over: Row): Row => ({
  component: 'reported', policy_id: 'p1', claim_id: null, notification_id: null, entity_id: null, currency_code: 'USD', statutory: 0, estimate: 0,
  ceded_statutory: 0, ceded_estimate: 0, rate_uzs: 10000, loss_date: null, basis: 'premium', detail: {}, policy_number: 'TCI-2026-0001',
  policyholder: 'Samarkand Textile', claim_number: null, buyer: null, ...over,
})
const LINES = [
  line({ component: 'unearned', statutory: 24000, estimate: 10000, ceded_statutory: 4000, detail: { written: 24000, earned: 14000 } }),
  line({ component: 'ibnr', statutory: 2400, estimate: 6000 }),
  line({ component: 'notified', notification_id: 'n1', buyer: 'Bishkek Medical Supply LLC', estimate: 3000, basis: 'overdue', loss_date: '2026-10-10' }),
]
const component = (name: string, statutory: number, estimate: number): Row => ({ component: name, statutory, estimate, ceded_statutory: 0, ceded_estimate: 0 })
const VALUATION: Row = {
  id: 'v1', valuation_number: 'RV-2026-0001', as_of: '2026-06-30', note: null, created_at: '2026-07-05T08:00:00Z', created_by_name: 'Timur', cancelled_at: null,
  cancel_reason: null, may_cancel: true, components: [component('unearned', 200000000, 90000000), component('ibnr', 24000000, 50000000)],
  assumptions: { acquisition_pct: 0, prevention_pct: 0, handling_pct: 3, ibnr_min_pct: 10, loss_ratio_pct: 50, reporting_lag_months: 6, overdue_pct: [10, 25, 50, 75] },
}
const RUN_OFF = { valuation_id: 'v1', as_of: '2026-06-30', reserved: 50000000, paid_since: 70000000, remaining: 10000000, result: -30000000 }

async function open(browser: Browser, size: (typeof WIDTHS)[number], role: DemoRole, path: string, claimLines: Row[] = []) {
  const fixture = loadFixture(role)!
  const recorded = replay(fixture)
  const sent: { fn: string; body: Row }[] = []
  const context = await browser.newContext({ viewport: size })
  await sealNetwork(context)
  await stubBackend(context, {
    lang: 'ru',
    user: fixture.user,
    respond: (r) => {
      if (r.resource === 'reserve_position') return { json: [...LINES, ...claimLines] }
      if (r.resource === 'reserve_runoff') return { json: [RUN_OFF] }
      if (r.resource === 'v_reserve_valuations') return { json: [VALUATION] }
      if (r.resource === 'v_reserve_valuation_lines') return { json: LINES }
      if (r.resource === 'claim_estimates') return { json: [] }
      if (/reserve_valuation|claim_estimate/.test(r.resource)) {
        sent.push({ fn: r.resource, body: JSON.parse(r.body ?? '{}') as Row })
        return { json: 'v1' }
      }
      return recorded(r)
    },
  })
  const page = await context.newPage()
  await page.goto(path)
  return { context, page, sent }
}

async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)
}

for (const size of WIDTHS) {
  test(`the views and a kept calculation at ${size.width}px`, async ({ browser }) => {
    const { context, page, sent } = await open(browser, size, 'commercial', '/reserves')
    // By the regulation: 240 + 24 million, 40 of them the reinsurers'.
    await expect(page.locator('[data-component=total]')).toContainText('264,000,000')
    await expect(page.locator('[data-component=total]')).toContainText('224,000,000')
    await expect(page.locator('[data-component=notified]')).toContainText('—')
    await page.getByRole('button', { name: 'Наша оценка' }).click()
    await expect(page.locator('[data-component=total]')).toContainText('190,000,000')
    await fits(page)

    await page.getByRole('tab', { name: 'По претензиям' }).click()
    await expect(page.locator('tbody tr').first()).toContainText('Bishkek Medical Supply LLC')
    await fits(page)
    await page.getByRole('tab', { name: 'По полисам' }).click()
    await expect(page.locator('tbody tr').first()).toContainText('Samarkand Textile')
    await fits(page)
    await page.getByRole('tab', { name: 'Расчёты' }).click()
    await expect(page.locator('tbody tr').first()).toContainText('не хватило')
    await fits(page)

    await page.getByRole('button', { name: 'Рассчитать на дату' }).click()
    const form = page.getByRole('dialog')
    await expect(form.locator('[data-fix-preview]')).toContainText('224,000,000 UZS')
    await form.getByLabel('Примечание').fill('За квартал')
    await fits(page)
    await form.getByRole('button', { name: 'Сохранить расчёт' }).click()
    await expect(page).toHaveURL(/\/reserves\/v1$/)
    expect(sent[0]).toMatchObject({ fn: 'fix_reserve_valuation', body: { p_note: 'За квартал' } })
    // A quarter's last day is offered, whatever today is.
    expect(String(sent[0]!.body.p_as_of)).toMatch(/-(03-31|06-30|09-30|12-31)$/)

    await expect(page.getByRole('heading', { name: 'Резервы на 30 июн. 2026' })).toBeVisible()
    await expect(page.getByText('70,000,000 UZS', { exact: false })).toBeVisible()
    await fits(page)
    await page.getByRole('button', { name: 'Отменить расчёт' }).click()
    const ask = page.getByRole('dialog')
    await expect(ask.getByRole('button', { name: 'Отменить расчёт' })).toBeDisabled()
    await ask.getByLabel('Причина').fill('Не было курса')
    await ask.getByRole('button', { name: 'Отменить расчёт' }).click()
    await expect(ask).toHaveCount(0)
    expect(sent.at(-1)).toEqual({ fn: 'cancel_reserve_valuation', body: { p_id: 'v1', p_reason: 'Не было курса' } })
    await context.close()
  })

  test(`the claims desk estimates a claim at ${size.width}px`, async ({ browser }) => {
    const { context, page, sent } = await open(browser, size, 'claims', '/claims')
    await page.locator('tbody tr a').first().click()
    await expect(page).toHaveURL(/\/claims\/[0-9a-f-]+/)
    const card = page.locator('[data-claim-reserve]')
    await card.getByRole('button', { name: 'Изменить оценку' }).click()
    const form = page.getByRole('dialog')
    const save = form.getByRole('button', { name: 'Сохранить оценку' })
    await form.getByLabel(/Сколько, скорее всего, выплатим|Сколько ожидаем вернуть/).first().fill('1000')
    await expect(save).toBeDisabled()
    await form.getByLabel('На чём основана оценка').fill('План выплат байера')
    await fits(page)
    await save.click()
    await expect(form).toHaveCount(0)
    expect(sent[0]).toMatchObject({ fn: 'set_claim_estimate', body: { p_reason: 'План выплат байера' } })
    expect([sent[0]!.body.p_loss, sent[0]!.body.p_recovery]).toContain(1000)
    await context.close()
  })
}
