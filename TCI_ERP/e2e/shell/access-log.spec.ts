/**
 * The access log (0145): what the application reports as pages open, print
 * and export, and the admin's reading of it. The network is SEALED.
 */

import { expect, test } from '@playwright/test'
import type { Browser } from '@playwright/test'

import { sealNetwork } from '../support/network'
import { stubBackend } from '../support/stub'

test.use({ launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined } })

type Row = Record<string, unknown>
const COMPANY = '11111111-2222-4333-8444-555555555555'
const PERSON = '21111111-2222-4333-8444-555555555555'
const entity = {
  id: COMPANY, name: 'Очень длинное название компании-покупателя из Ташкентской области MChJ', country_code: 'UZ', industry_id: null,
  registration_number: '301234567', legal_form: 'MChJ', founded_date: null, website: null, address: null, contact_person: null,
  contact_email: null, contact_phone: null, notes: null, created_by: null, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
}
const row = (id: number, over: Row = {}): Row => ({
  id, at: '2026-12-28T05:01:00Z', user_id: PERSON, person: 'Анна Каримова', email: 'anna@example.com', role: 'sales', action: 'open',
  object_type: 'legal_entity', object_id: COMPANY, label: entity.name, company: null, file_name: null, ip_masked: '203.0.113.0/24', ...over,
})

async function open(browser: Browser, size: { width: number; height: number }, role: string, path: string) {
  const context = await browser.newContext({ viewport: size })
  await sealNetwork(context)
  const sent: { fn: string; body: Row }[] = []
  await stubBackend(context, {
    lang: 'ru',
    roles: [role],
    respond: (r) => {
      const body = () => JSON.parse(r.body ?? '{}') as Row
      if (r.resource === 'record_access') { sent.push({ fn: r.resource, body: body() }); return { status: 200, json: null } }
      if (r.resource === 'legal_entities') return { json: r.single ? entity : [entity] }
      if (r.resource === 'access_log_people')
        return { json: [{ user_id: PERSON, person: 'Анна Каримова', email: 'anna@example.com', role: 'sales', opened: 47, companies: 45, files: 3, last_at: '2026-12-28T05:01:00Z', unusual: [{ day: '2026-12-28', opened: 47, files: 3, usual: 6.5 }] }] }
      if (r.resource === 'access_log_page') {
        sent.push({ fn: r.resource, body: body() })
        return { json: [row(3), row(2, { action: 'export', object_type: 'list', object_id: null, label: null, file_name: 'companies.csv' }), row(1, { action: 'print', object_type: 'policy', label: 'TCI-2026-0007', company: 'Tashkent Cotton Export' })] }
      }
      return undefined
    },
  })
  const page = await context.newPage()
  await page.goto(path)
  return { context, page, sent }
}

test('a page reports its object once, and its printing', async ({ browser }) => {
  const { context, page, sent } = await open(browser, { width: 1440, height: 900 }, 'sales', `/entities/${COMPANY}`)
  const mine = () => sent.filter((s) => s.fn === 'record_access').map((s) => s.body)
  await expect.poll(mine).toEqual([{ p_action: 'open', p_object_type: 'legal_entity', p_object_id: COMPANY, p_file_name: null }])
  await expect(page.getByRole('link', { name: 'Кто открывал' })).toHaveCount(0)
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')))
  await expect.poll(() => mine().at(-1)?.p_action).toBe('print')
  await page.getByRole('link', { name: 'Организации' }).first().click()
  await page.goBack()
  await expect(page).toHaveURL(new RegExp(COMPANY))
  expect(mine().filter((b) => b.p_action === 'open')).toHaveLength(1)
  await context.close()
})

for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`admin reads the log by person and company at ${size.width} px`, async ({ browser }) => {
    const { context, page, sent } = await open(browser, size, 'admin', `/admin?tab=access&company=${COMPANY}`)
    await expect(page.getByText('Анна Каримова: гораздо больше обычного')).toBeVisible()
    await expect(page.locator('[data-access-row]')).toHaveCount(3)
    await expect(page.locator('[data-access-row="export"]')).toContainText('companies.csv')
    await expect(page.locator('[data-access-row="print"]').getByRole('link')).toHaveAttribute('href', `/policies/${COMPANY}`)
    // On a slow computer the second filter is pressed before the first has been
    // drawn, and must not undo it.
    const cdp = await context.newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 12 })
    await page.locator('[data-access-person]').getByRole('button', { name: 'Показать' }).click()
    await page.getByRole('button', { name: 'Печать и файлы' }).click()
    await expect.poll(() => sent.filter((s) => s.fn === 'access_log_page').at(-1)?.body).toEqual({
      p_days: 30, p_user_id: PERSON, p_entity_id: COMPANY, p_files_only: true, p_before: null,
    })
    await expect(page.getByText('Записи: Анна Каримова')).toBeVisible()
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/access-${size.width}.png`, fullPage: true })
    await context.close()
  })
}
