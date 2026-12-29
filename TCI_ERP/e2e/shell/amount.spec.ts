/**
 * The amount field under fast hands: what is typed in one go stays in order,
 * a digit put in the middle keeps its caret, and an amount selected to be
 * replaced is replaced, never added to. The network is SEALED.
 */

import { expect, test } from '@playwright/test'

import { loadFixture, replay } from '../layout/fixtures'
import { sealNetwork } from '../support/network'
import { stubBackend } from '../support/stub'

test.use({ launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined } })

test('an amount typed, corrected in the middle and replaced at once', async ({ browser }) => {
  const fixture = loadFixture('credit')!
  const recorded = replay(fixture)
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const seal = await sealNetwork(context)
  await stubBackend(context, {
    lang: 'ru',
    user: fixture.user,
    respond: (r) =>
      r.resource === 'buyer_debts'
        ? { json: [{ policy_id: 'p', policy_number: 'TCI-2026-0001', policyholder_id: 'h', policyholder_name: 'Samarkand Textile', buyer_id: 'b', buyer_name: 'Izmir Trading House', buyer_country: 'TR', currency_code: 'USD', limit_amount: 100000, cover: 100000, outcome: 'approved', outstanding: null, overdue: null, as_of: null, over_limit: 0, rate_uzs: 12000 }] }
        : r.resource === 'policies' && !r.url.searchParams.has('id')
          ? { json: [{ id: 'p', entity_id: 'h', policy_number: 'TCI-2026-0001', status: 'active', currency_code: 'USD', legal_entities: { name: 'Samarkand Textile' } }] }
          : recorded(r),
  })
  const page = await context.newPage()
  await page.goto('/limits?view=debt')
  await page.getByRole('button', { name: 'Внести задолженность' }).click()
  const field = page.getByRole('dialog').getByLabel('Задолженность: Izmir')
  await field.click()

  // Everything inside one frame of the page, as a scanner or a macro types.
  const inOneFrame = (steps: (string | [number, number])[]) =>
    field.evaluate((el: HTMLInputElement, all) => {
      el.focus()
      for (const s of all) {
        if (typeof s === 'string') document.execCommand('insertText', false, s)
        else el.setSelectionRange(s[0], s[1])
      }
    }, steps)

  await inOneFrame(['1', '2', '3', '4', '5', '6', '7'])
  await expect(field).toHaveValue('1,234,567')
  await inOneFrame([[1, 1], '9', '8'])
  await expect(field).toHaveValue('198,234,567')
  // Typed and selected again within one frame; the next keys replace it.
  await inOneFrame([[0, 11], '95000', [0, 6]])
  await page.keyboard.type('5000')
  await expect(field).toHaveValue('5,000')
  // A key the field does not take changes nothing and moves nothing.
  await field.evaluate((el: HTMLInputElement) => el.setSelectionRange(1, 1))
  await page.keyboard.type('x7')
  await expect(field).toHaveValue('57,000')

  expect(seal.violations()).toEqual([])
  await context.close()
})
