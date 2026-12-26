/**
 * Premium accounts (0124): the debt by age and one debtor's card, a contact
 * recorded, additional premium billed, a statement prepared, answered on
 * paper, printed — and answered by the policyholder in the portal. At 1440 px
 * and on a phone, nothing past the edge of the window. The arguments the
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

const bill = (over: Row): Row => ({
  instalment_id: 'i1', policy_id: 'p1', policy_number: 'TCI-2026-0001', policy_status: 'active', entity_id: 'e1', entity_name: 'Samarkand Textile',
  currency_code: 'USD', sequence: 1, origin: 'schedule', due_date: '2026-10-01', amount: 5000, paid_amount: 0, outstanding: 5000, invoice_number: 'INV-1',
  invoice_date: '2026-09-15', derived_status: 'overdue', days_overdue: 40, bucket: 'd60', rate_uzs: 12000, ...over,
})
const BILLS = [
  bill({}),
  bill({ instalment_id: 'i2', sequence: 2, due_date: '2027-01-01', invoice_number: null, invoice_date: null, derived_status: 'pending', days_overdue: 0, bucket: 'not_due' }),
  bill({ instalment_id: 'i3', policy_id: 'p2', policy_number: 'TCI-2026-0002', entity_id: 'e2', entity_name: 'Tashkent Grain Trading and Logistics', outstanding: 900, amount: 900, days_overdue: 120, bucket: 'older' }),
]
const ADDITIONAL = {
  policy_id: 'p1', policy_number: 'TCI-2026-0001', policy_status: 'active', entity_id: 'e1', entity_name: 'Samarkand Textile', currency_code: 'USD',
  premium_basis: 'minimum_with_adjustment', minimum_premium: 20000, earned_premium: 27200, due_total: 27200, billed_total: 20000, unbilled: 7200,
  expiry_date: '2027-03-31', final: false, declarations_accepted: 3, rate_uzs: 12000,
}
const FIGURES = {
  opening: 1000, debit: 5000, credit: 2000, closing: 4000,
  lines: [
    { on: '2026-09-15', kind: 'bill', policy_number: 'TCI-2026-0001', document: 'INV-1', due: '2026-10-01', debit: 5000, credit: 0 },
    { on: '2026-10-02', kind: 'payment', policy_number: 'TCI-2026-0001', document: 'PO-77', due: null, debit: 0, credit: 2000 },
  ],
}
const STATEMENT = {
  id: 's1', statement_number: 'AS-2026-0001', entity_id: 'e2', entity_name: 'Tashkent Grain Trading and Logistics', currency_code: 'USD',
  period_from: '2026-01-01', period_to: '2026-11-30', figures: FIGURES, closing_balance: 4000, note: null, status: 'issued', insurer_name: 'Mosaic',
  issued_at: '2026-12-02T08:00:00Z', answered_at: null, their_balance: null, their_comment: null,
}
const FOLLOWUP = { id: 'f1', entity_id: 'e2', channel: 'call', contacted_on: '2026-11-01', note: 'Обещали после выручки', promised_on: '2026-11-10', created_by: null, created_at: '2026-11-01T08:00:00Z' }
const WRITES = /^(bill_additional_premium|cancel_premium_|record_premium_|issue_premium_statement|client_answer_premium_statement)/

async function open(browser: Browser, size: (typeof WIDTHS)[number], role: DemoRole, path: string) {
  const fixture = loadFixture(role)!
  const recorded = replay(fixture)
  const sent: { fn: string; body: Row }[] = []
  const context = await browser.newContext({ viewport: size })
  await sealNetwork(context)
  await stubBackend(context, {
    lang: 'ru',
    user: fixture.user,
    respond: (r) => {
      if (r.resource === 'v_premium_receivables') return { json: BILLS }
      if (r.resource === 'v_additional_premium') return { json: [ADDITIONAL] }
      if (r.resource === 'v_premium_to_return')
        return { json: [{ policy_id: 'p3', policy_number: 'TCI-2026-0003', policy_status: 'annulled', entity_id: 'e1', entity_name: 'Samarkand Textile', currency_code: 'EUR', credit: 1500, rate_uzs: 13000 }] }
      if (r.resource === 'premium_followups') return { json: [FOLLOWUP] }
      if (r.resource === 'v_premium_statements' || r.resource === 'v_client_premium_statements') return { json: [STATEMENT] }
      if (r.resource === 'premium_statement_preview') return { json: FIGURES }
      if (r.resource === 'policies')
        return { json: [{ id: 'p1', entity_id: 'e1', currency_code: 'USD', status: 'active', policy_number: 'TCI-2026-0001', legal_entities: { name: 'Samarkand Textile' } }] }
      if (WRITES.test(r.resource)) {
        sent.push({ fn: r.resource, body: JSON.parse(r.body ?? '{}') as Row })
        return { json: 's1' }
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
  test(`debtors, a contact, additional premium, a refund at ${size.width}px`, async ({ browser }) => {
    const { context, page, sent } = await open(browser, size, 'commercial', '/premium')
    const rows = page.locator('#premium-debtors tbody tr, tbody tr')
    // The largest overdue amount first, whatever its age.
    await expect(rows.first()).toContainText('Samarkand Textile')
    await expect(rows.nth(1)).toContainText('Не оплачено')
    await fits(page)
    // An age is a filter.
    await page.getByRole('button', { name: /Свыше 90 дней/ }).click()
    await expect(rows).toHaveCount(1)
    await rows.first().click()
    const card = page.getByRole('dialog')
    await expect(card.locator('[data-followups]')).toContainText('Обещали после выручки')
    await expect(card).toContainText('120 дней')
    await fits(page)
    await card.getByRole('button', { name: 'Записать контакт' }).click()
    const form = page.getByRole('dialog').last()
    await form.getByText('Встреча', { exact: true }).click()
    await expect(form.getByRole('button', { name: 'Записать', exact: true })).toBeDisabled()
    await form.getByLabel('О чём договорились').fill('Оплатят в пятницу')
    await fits(page)
    await form.getByRole('button', { name: 'Записать', exact: true }).click()
    await expect.poll(() => sent.at(-1)).toMatchObject({ fn: 'record_premium_followup', body: { p_entity_id: 'e2', p_channel: 'meeting', p_note: 'Оплатят в пятницу' } })
    await page.keyboard.press('Escape')

    await page.goto('/premium?view=additional&policy=p1')
    const billing = page.getByRole('dialog')
    await expect(billing).toContainText('7,200.00 USD')
    await fits(page)
    await billing.getByRole('button', { name: 'Выставить счёт' }).click()
    await expect(billing).toHaveCount(0)
    expect(sent.at(-1)).toMatchObject({ fn: 'bill_additional_premium', body: { p_policy_id: 'p1', p_invoice_number: 'INV-TCI-2026-0001-A' } })

    await page.goto('/premium')
    await page.locator('[data-to-return]').getByRole('button', { name: 'Записать возврат' }).click()
    const refund = page.getByRole('dialog')
    await refund.getByLabel('Номер платёжного документа').fill('PO-9')
    await refund.getByRole('button', { name: 'Записать возврат' }).click()
    await expect(refund).toHaveCount(0)
    expect(sent.at(-1)).toMatchObject({ fn: 'record_premium_refund', body: { p_policy_id: 'p3', p_amount: 1500, p_reference: 'PO-9' } })

    await page.getByRole('tab', { name: 'Счета' }).click()
    await expect(page.locator('tbody tr')).toHaveCount(3)
    await expect(page.locator('tbody tr').nth(1)).toContainText('Счёт не выставлен')
    await fits(page)
    // The bank statements' old address leads here.
    await page.goto('/policies?view=payments')
    await expect(page).toHaveURL(/\/premium\?view=payments$/)
    await fits(page)
    await context.close()
  })

  test(`a statement prepared, answered on paper and printed at ${size.width}px`, async ({ browser }) => {
    const { context, page, sent } = await open(browser, size, 'commercial', '/premium?view=statements')
    await expect(page.locator('tbody tr').first()).toContainText('должен страхователь')
    await page.getByRole('button', { name: 'Подготовить акт' }).click()
    const form = page.getByRole('dialog')
    await form.locator('select').selectOption({ label: 'Samarkand Textile · USD' })
    await expect(form.locator('[data-preview-closing]')).toContainText('4,000.00 USD')
    await fits(page)
    await form.getByRole('button', { name: 'Отправить страхователю' }).click()
    await expect(page).toHaveURL(/\/premium\/statements\/s1$/)
    expect(sent.at(-1)).toMatchObject({ fn: 'issue_premium_statement', body: { p_entity_id: 'e1', p_currency: 'USD' } })
    await expect(page.locator('tbody tr').last()).toContainText('4,000.00')
    await fits(page)
    await page.getByRole('button', { name: 'Записать ответ' }).click()
    const answer = page.getByRole('dialog')
    await answer.getByText('Не согласен', { exact: true }).click()
    await expect(answer.getByRole('button', { name: 'Отправить расхождение' })).toBeDisabled()
    await answer.getByLabel('Сальдо по их данным').fill('3500')
    await answer.getByLabel('Что не сходится').fill('Нет оплаты от 5 ноября')
    await fits(page)
    await answer.getByRole('button', { name: 'Отправить расхождение' }).click()
    await expect(answer).toHaveCount(0)
    expect(sent.at(-1)).toEqual({ fn: 'record_premium_statement_answer', body: { p_id: 's1', p_agreed: false, p_balance: 3500, p_comment: 'Нет оплаты от 5 ноября' } })
    await page.getByRole('link', { name: 'Печать' }).click()
    await expect(page.locator('[data-print-result]')).toContainText('4,000.00 USD')
    await page.getByRole('button', { name: 'EN' }).click()
    await expect(page.locator('[data-print-result]')).toContainText('owes Mosaic 4,000.00 USD')
    await context.close()
  })

  test(`the policyholder answers in the portal at ${size.width}px`, async ({ browser }) => {
    const { context, page, sent } = await open(browser, size, 'client', '/portal')
    await page.getByRole('link', { name: /Акт сверки AS-2026-0001 ждёт вашего ответа/ }).first().click()
    await expect(page).toHaveURL(/\/portal\/premium\/statements\/s1$/)
    await fits(page)
    await page.locator('[data-answer]').getByRole('button', { name: 'Согласен', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Подтвердить сальдо' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(sent.at(-1)).toEqual({ fn: 'client_answer_premium_statement', body: { p_id: 's1', p_agreed: true, p_balance: null, p_comment: null } })
    await page.goto('/portal/premium')
    await expect(page.locator('[data-statements]')).toContainText('AS-2026-0001')
    await fits(page)
    await context.close()
  })
}

test('sales reads the debts and records contacts, but issues nothing', async ({ browser }) => {
  const { context, page } = await open(browser, WIDTHS[0], 'sales', '/premium')
  await expect(page.locator('tbody tr').first()).toContainText('Samarkand Textile')
  await expect(page.getByRole('tab', { name: 'Банковские выписки' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Записать возврат' })).toHaveCount(0)
  await page.getByRole('tab', { name: 'Акты сверки' }).click()
  await expect(page.getByRole('button', { name: 'Подготовить акт' })).toHaveCount(0)
  await context.close()
})
