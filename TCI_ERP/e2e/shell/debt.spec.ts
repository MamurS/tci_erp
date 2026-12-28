/**
 * What the buyers owe (0135): the staff view of «Кредитные лимиты» and the
 * portal page, each with the form that reports it. 1440 px and a phone.
 */

import { expect, test } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'

import { loadFixture, replay } from '../layout/fixtures'
import { sealNetwork } from '../support/network'
import { stubBackend } from '../support/stub'

test.use({ launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined } })

type Row = Record<string, unknown>
const day = (back: number) => new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10)
const POLICY = 'fc674ddf-0d51-5e62-75e4-e372915e15a5'
const row = (n: number, name: string, over: Row = {}): Row => ({
  policy_id: POLICY, policy_number: 'TCI-2026-0001', policyholder_id: 'h', policyholder_name: 'Samarkand Textile Export JSC',
  buyer_id: `99999999-0000-4000-8000-00000000000${n}`, buyer_name: name, buyer_country: 'TR', currency_code: 'USD', request_id: 'r', decision_id: 'd',
  outcome: 'approved', limit_amount: 100000, cover: 100000, line_id: `l${n}`, outstanding: 40000, overdue: 0, as_of: day(70),
  reported_at: `${day(70)}T00:00:00Z`, reported_via: 'portal', before_amount: 35000, before_on: day(100), over_limit: 0, rate_uzs: 12000, ...over,
})
const ROWS = [
  row(1, 'Izmir Trading House Anonim Sirketi', { outstanding: 135000, overdue: 12000, over_limit: 35000, as_of: day(3) }),
  row(2, 'Almaty Trade Center', { outstanding: 9000, as_of: day(3) }),
  row(3, 'Berliner Textilhandel GmbH', { outstanding: null, overdue: null, as_of: null, before_amount: null }),
  row(4, 'Milano Moda', { outcome: 'revoked', limit_amount: null, cover: null, outstanding: 5000, over_limit: 5000, as_of: day(3) }),
]

async function open(browser: Browser, width: number, role: 'credit' | 'client', path: string) {
  const fixture = loadFixture(role)!
  const recorded = replay(fixture)
  const sent: Row[] = []
  const context = await browser.newContext({ viewport: { width, height: 900 } })
  const seal = await sealNetwork(context)
  await stubBackend(context, {
    lang: 'ru',
    user: fixture.user,
    respond: (r) => {
      if (r.resource === 'buyer_debts' || r.resource === 'client_buyer_debts') return { json: ROWS }
      if (r.resource === 'policies' && !r.url.searchParams.has('id')) {
        return { json: [{ id: POLICY, entity_id: 'h', policy_number: 'TCI-2026-0001', status: 'active', currency_code: 'USD', legal_entities: { name: 'Samarkand Textile Export JSC' } }] }
      }
      if (r.resource === 'client_match_buyers') return { json: [{ ord: 1, entity_id: ROWS[1].buyer_id, name: 'Almaty Trade Center', country_code: 'KZ', registration_number: null }] }
      if (r.resource === 'client_report_debt' || r.resource === 'record_debt_report') {
        sent.push(JSON.parse(r.body || '{}') as Row)
        return { json: 'x' }
      }
      return recorded(r)
    },
  })
  const page = await context.newPage()
  await page.goto(path)
  return { page, sent, done: async () => { expect(seal.violations()).toEqual([]); await context.close() } }
}

const shot = (page: Page, name: string) => (process.env.SHOT_DIR ? page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` }) : undefined)
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)

for (const width of [1440, 390]) {
  test(`${width}px: staff see who owes more than the limit and enter a list`, async ({ browser }) => {
    const { page, sent, done } = await open(browser, width, 'credit', '/limits?view=debt')
    const view = page.locator('[data-debt-view]')
    await expect(view.getByText('выше на 35')).toBeVisible()
    await expect(view.getByText('Нет свежих сведений', { exact: true })).toBeVisible()
    expect(await fits(page)).toBeLessThanOrEqual(0)
    await shot(page, `debt-staff-${width}`)
    await view.getByText(/^Почти не используется/).click()
    await expect(view.getByText('Almaty Trade Center')).toBeVisible()
    await expect(view.getByText('Izmir Trading House Anonim Sirketi')).toHaveCount(0)

    await page.getByRole('button', { name: 'Внести задолженность' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.locator('[data-debt-row]')).toHaveCount(4)
    await dialog.getByLabel('Задолженность: Izmir').fill('90000')
    await dialog.getByLabel('Из неё просрочено: Izmir').fill('95000')
    await expect(dialog.getByRole('button', { name: 'Сохранить' })).toBeDisabled()
    await dialog.getByLabel('Из неё просрочено: Izmir').fill('5000')
    await shot(page, `debt-form-${width}`)
    await dialog.getByRole('button', { name: 'Сохранить' }).click()
    await expect(dialog).toHaveCount(0)
    expect(sent[0].p_rows).toEqual([{ entity_id: ROWS[0].buyer_id, outstanding: 90000, overdue: 5000 }])
    await done()
  })

  test(`${width}px: the policyholder reports from an Excel list`, async ({ browser }) => {
    const { page, sent, done } = await open(browser, width, 'client', '/portal/debt')
    await expect(page.locator('[data-portal-debt]').getByText('выше на 35')).toBeVisible()
    expect(await fits(page)).toBeLessThanOrEqual(0)
    await shot(page, `debt-portal-${width}`)
    await page.getByRole('button', { name: 'Сообщить задолженность' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('button', { name: 'Список из Excel' }).click()
    await dialog.getByLabel('Строки таблицы').fill('Байер\tДолг\tПросрочено\nAlmaty Trade Center\t11 000\t0\nNobody\t7\t0')
    await dialog.getByRole('button', { name: 'Заполнить 2 строки' }).click()
    await expect(dialog.getByText('Nobody')).toBeVisible()
    await dialog.getByRole('button', { name: 'Остальные ничего не должны' }).click()
    await dialog.getByRole('button', { name: 'Отправить страховщику' }).click()
    await expect(page.getByText('Сведения отправлены страховщику')).toBeVisible()
    expect((sent[0].p_rows as Row[]).map((r) => r.outstanding).sort()).toEqual([0, 0, 0, 11000])
    await done()
  })
}
