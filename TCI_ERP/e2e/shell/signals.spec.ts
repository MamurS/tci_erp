/**
 * Early signals (0132): the buyers under cover that got worse, what happened
 * at one of them and the underwriter's answer; an analyst reads the same and
 * answers nothing. At 1440 px and on a phone. The network is SEALED.
 */

import { expect, test } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'

import { loadFixture, replay } from '../layout/fixtures'
import { sealNetwork } from '../support/network'
import { stubBackend } from '../support/stub'

test.use({ launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined } })

type Row = Record<string, unknown>
const signal = (key: string, weight: number, params: Row, fresh = true): Row => ({
  key, weight, params, new: fresh, since: '2026-12-20T08:00:00Z', marks: [`${key}:1`],
})
const buyer = (n: number, over: Row): Row => ({
  entity_id: `99999999-0000-4000-8000-00000000000${n}`, country_code: 'TR', grade: 'B2', limits_count: 2, policyholders_count: 2,
  exposure_uzs: 885500000, missing_rates: 0, is_new: true, since: '2026-12-20T08:00:00Z', last_review: null, ...over,
})
const BUYERS = [
  buyer(3, { name: 'DEMO Country Only LLC', level: 'note', signals: [signal('country_worse', 1, { from: 5, to: 6 })] }),
  buyer(2, {
    name: 'DEMO Warsaw Home Retail Sp. z o.o.', level: 'watch', is_new: false, grade: 'C1',
    signals: [signal('downgraded', 2, { from: 'B2', to: 'C1' }, false)],
    last_review: { outcome: 'watch', note: 'Quarterly figures next month.', next_on: '2027-01-27', at: '2026-12-21T08:00:00Z', by: 'x', by_name: 'Nodira Yusupova' },
  }),
  buyer(1, {
    name: 'DEMO Izmir Trading House Anonim Sirketi', level: 'act',
    signals: [
      signal('overdue_open', 3, { count: 1, days: 38 }), signal('overdue_declared', 2, { count: 1, amount_uzs: 124000000 }),
      signal('revenue_fell', 2, { pct: 24 }), signal('demand', 2, { count: 2 }),
    ],
  }),
]

async function open(browser: Browser, width: number, role: 'credit_underwriter' | 'credit_analyst', refuse?: string) {
  const fixture = loadFixture('credit')!
  const recorded = replay(fixture)
  const sent: Row[] = []
  const context = await browser.newContext({ viewport: { width, height: 900 } })
  const seal = await sealNetwork(context)
  await stubBackend(context, {
    lang: 'ru',
    user: fixture.user,
    respond: (r) => {
      if (r.resource === 'user_roles') return { json: [{ role }] }
      if (r.resource === 'acting_role') return { json: role }
      if (/^(current_user_roles|held_roles)$/.test(r.resource)) return { json: [role] }
      if (r.resource === 'buyer_watchlist') return { json: BUYERS }
      if (r.resource === 'review_buyer_signals') {
        sent.push(JSON.parse(r.body || '{}') as Row)
        return refuse ? { status: 400, json: { code: 'P0001', message: refuse } } : { json: null }
      }
      return recorded(r)
    },
  })
  const page = await context.newPage()
  return { page, sent, done: async () => { expect(seal.violations()).toEqual([]); await context.close() } }
}

const fits = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
const shot = (page: Page, name: string) =>
  process.env.SHOT_DIR ? page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` }) : undefined

for (const width of [1440, 390]) {
  test(`the unanswered come first; one is put on watch @${width}`, async ({ browser }) => {
    const { page, sent, done } = await open(browser, width, 'credit_underwriter')
    await page.goto('/limits?view=signals')
    const rows = page.locator('table tbody tr')
    await expect(rows).toHaveCount(3)
    await expect(rows.first()).toContainText('Izmir')
    await expect(rows.first()).toContainText('Открытых просрочек: 1, самая старая — 38 дн.')
    await expect(rows.first()).toContainText('и ещё 2')
    await expect(rows.nth(1)).toContainText('под наблюдением')
    await expect(rows.nth(2)).toContainText('Не требуется')
    await fits(page)
    await shot(page, `signals-${width}`)
    await page.getByText('Ждут ответа · 1', { exact: true }).click()
    await expect(rows).toHaveCount(1)
    await rows.first().getByText('Срочно').click()

    const dialog = page.getByRole('dialog')
    await expect(dialog.locator('[data-signals] li')).toHaveCount(4)
    const save = dialog.getByRole('button', { name: 'Сохранить ответ' })
    await expect(save).toBeDisabled()
    await dialog.getByText('Наблюдать', { exact: true }).click()
    await dialog.getByRole('textbox', { name: 'Почему' }).fill('Платит частями, график согласован.')
    await shot(page, `signals-dialog-${width}`)
    await fits(page)
    await dialog.getByRole('button', { name: 'Поставить под наблюдение' }).click()
    await expect(dialog).toBeHidden()
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({
      p_outcome: 'watch', p_note: 'Платит частями, график согласован.',
      p_seen: ['overdue_open:1', 'overdue_declared:1', 'revenue_fell:1', 'demand:1'],
    })
    expect(sent[0].p_next_on).toMatch(/^\d{4}-\d\d-\d\d$/)
    await done()
  })
}

test('a refusal is said in words and nothing typed is lost; reducing leads to the limits', async ({ browser }) => {
  const id = BUYERS[2].entity_id as string
  const refused = await open(browser, 1440, 'credit_underwriter', 'signals_changed')
  await refused.page.goto(`/limits?view=signals&buyer=${id}`)
  const dialog = refused.page.getByRole('dialog')
  await dialog.getByText('Лимиты оставить', { exact: true }).click()
  await dialog.getByRole('textbox', { name: 'Почему' }).fill('Причина ясна.')
  await dialog.getByRole('button', { name: 'Оставить лимиты' }).click()
  await expect(dialog).toContainText('появился новый сигнал')
  await expect(dialog.getByRole('textbox', { name: 'Почему' })).toHaveValue('Причина ясна.')
  await refused.done()

  const cut = await open(browser, 1440, 'credit_underwriter')
  await cut.page.goto(`/limits?view=signals&buyer=${id}`)
  const form = cut.page.getByRole('dialog')
  await form.getByText('Уменьшить или отозвать', { exact: true }).click()
  await form.getByRole('textbox', { name: 'Почему' }).fill('Не платит.')
  await form.getByRole('button', { name: 'Перейти к лимитам' }).click()
  await expect(cut.page).toHaveURL(`/entities/${id}?tab=limits`)
  await cut.done()
})

test('an analyst lands on the signals, reads them and answers nothing', async ({ browser }) => {
  const { page, done } = await open(browser, 1440, 'credit_analyst')
  await page.goto('/limits')
  await page.locator('table tbody tr').nth(1).getByText('Наблюдать').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Quarterly figures next month.')
  await expect(dialog.getByRole('radio')).toHaveCount(0)
  await expect(dialog.getByRole('link', { name: 'Лимиты байера' })).toBeVisible()
  await shot(page, 'signals-analyst')
  await done()
})
