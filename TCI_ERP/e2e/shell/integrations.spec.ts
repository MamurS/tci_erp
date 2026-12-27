/**
 * Money in and out of the other programs (0129): the bank-client file made for
 * 1C read without any setup, and the movements of a period taken away as one
 * Excel sheet. At 1440 px and on a phone. The network is SEALED.
 */

import { readFile } from 'node:fs/promises'

import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

import { loadFixture, replay } from '../layout/fixtures'
import { sealNetwork } from '../support/network'
import { stubBackend } from '../support/stub'

test.use({ launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined } })

type Row = Record<string, unknown>
const OWN = '20208000900000000001'
const statement = (own: string) => `1CClientBankExchange
ВерсияФормата=1.02
Кодировка=Windows
ДатаНачала=01.12.2026
ДатаКонца=31.12.2026
РасчСчет=${own}
СекцияДокумент=Платежное поручение
Номер=15
Дата=09.12.2026
Сумма=1250000.50
ПлательщикСчет=20208000100000000077
Плательщик1=ООО Самарканд Текстиль
ПлательщикИНН=301234567
ПолучательСчет=${own}
ДатаПоступило=10.12.2026
НазначениеПлатежа=Страховая премия
КонецДокумента
СекцияДокумент=Платежное поручение
Номер=16
Дата=11.12.2026
Сумма=500
ПлательщикСчет=${own}
ДатаСписано=11.12.2026
ПолучательСчет=20208000100000000077
КонецДокумента
КонецФайла
`
const movement = (over: Row): Row => ({
  movement_id: 'premium:1', kind: 'premium_payment', flow: 'received', moved_on: '2026-12-10', document: 'PO-1', counterparty: 'Samarkand Textile Manufacturing and Export',
  tax_id: '301234567', country_code: 'UZ', policy_number: 'TCI-2026-0001', claim_number: null, currency_code: 'USD', amount: 12500, rate_uzs: 12000, amount_uzs: 150000000, note: null, ...over,
})
const MOVEMENTS = [
  movement({ movement_id: 'bill:1', kind: 'premium_bill', flow: 'accrued', document: 'INV-1' }),
  movement({}),
  movement({ movement_id: 'premium:2', amount: -500, amount_uzs: -6000000, document: 'PO-1' }),
  movement({ movement_id: 'claim:1', kind: 'claim_payment', flow: 'paid', claim_number: 'CL-2026-0001', amount: 30000, rate_uzs: null, amount_uzs: null }),
]

async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)
}

for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`the 1C bank file and the accounting sheet at ${size.width}px`, async ({ browser }) => {
    const fixture = loadFixture('commercial')!
    const recorded = replay(fixture)
    const sent: { fn: string; body: Row }[] = []
    const context = await browser.newContext({ viewport: size, acceptDownloads: true })
    await sealNetwork(context)
    await stubBackend(context, {
      lang: 'ru',
      user: fixture.user,
      respond: (r) => {
        if (r.resource === 'bank_statement_imports' || r.resource === 'bank_statement_profiles') return { json: [] }
        if (r.resource === 'currencies') return { json: [{ code: 'USD' }, { code: 'UZS' }] }
        if (r.resource === 'import_bank_statement' || r.resource === 'accounting_movements') {
          sent.push({ fn: r.resource, body: JSON.parse(r.body ?? '{}') as Row })
          return { json: r.resource === 'accounting_movements' ? MOVEMENTS : { import_id: 'i1', matched: 0, suggested: 1, unmatched: 0, duplicate: 0 } }
        }
        return recorded(r)
      },
    })
    const page = await context.newPage()
    await page.goto('/premium?view=payments')
    const choose = (own: string) =>
      page.locator('input[type=file]').setInputFiles({ name: 'kl_to_1c.txt', mimeType: 'text/plain', buffer: Buffer.from(statement(own)) })

    // An account that does not say its currency: the one thing asked.
    await choose('12345')
    const submit = page.getByRole('button', { name: /^Импортировать/ })
    await expect(submit).toBeDisabled()
    await page.getByLabel('Валюта выписки').selectOption('USD')
    await expect(submit).toBeEnabled()

    await choose(OWN)
    await expect(page.getByText(`${OWN} ·`)).toBeVisible()
    await expect(page.getByText('Столбцы', { exact: true })).toHaveCount(0)
    await expect(page.getByText('1,250,000.50')).toBeVisible()
    await fits(page)
    await submit.click()
    await expect.poll(() => sent.find((s) => s.fn === 'import_bank_statement')?.body).toMatchObject({
      p_profile_id: null,
      p_lines: [{ amount: 1250000.5, currency: 'UZS', value_date: '2026-12-10', reference: '15', payer_tax_id: '301234567' }],
    })

    await page.getByRole('tab', { name: 'Для бухгалтерии' }).click()
    await expect(page.locator('#premium-accounting tbody tr, tbody tr')).toHaveCount(4)
    await fits(page)
    await page.getByRole('button', { name: 'Прошлый квартал' }).click()
    await expect.poll(() => new Set(sent.filter((s) => s.fn === 'accounting_movements').map((s) => s.body.p_from)).size).toBe(2)
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Скачать Excel' }).click()
    const file = await download
    expect(file.suggestedFilename()).toMatch(/^TCI_\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.xlsx$/)
    expect((await readFile(await file.path())).length).toBeGreaterThan(1000)
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/acc-${size.width}.png`, fullPage: true })
    await context.close()
  })
}
