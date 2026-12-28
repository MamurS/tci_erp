/**
 * Beneficiaries and brokers (0138): the policy's «Участники», the broker of a
 * submission, the brokers' accounts, a claim paid to the bank or past it, and
 * what the portal shows. 1440 px and a phone; the network is SEALED.
 */

import { expect, test } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'

import { loadFixture, replay } from '../layout/fixtures'
import type { DemoRole } from '../layout/screens'
import { sealNetwork } from '../support/network'
import { stubBackend } from '../support/stub'

test.use({ launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined } })

type Row = Record<string, unknown>
const POLICY = 'fc674ddf-0d51-5e62-75e4-e372915e15a5'
const REQUEST = '38eb2ba9-a436-4c73-334b-bc5e6be7d416'
const CLAIM = '9a90d627-4adf-4bc9-a5ce-a476c95fca4b'
const BANK = 'Silk Road Trade Bank Aksiyadorlik Jamiyati'
const BROKER = 'Registan Insurance Brokers MChJ'
const COMPANIES = [
  { id: 'bank', name: BANK },
  { id: 'broker', name: BROKER },
  { id: 'b1', name: 'Almaty Trade Center' },
].map((c) => ({ ...c, country_code: 'UZ', registration_number: '301', countries: null, industries: null, financial_statements: [] }))
const PAYEE = {
  id: 'y1', policy_id: POLICY, entity_id: 'bank', all_buyers: false, reference: 'Договор уступки № 14', signed_on: '2026-02-01', valid_from: '2026-02-01',
  ended_on: null, end_reason: null, note: null, party: { name: BANK }, policy_payee_buyers: [{ entity_id: 'b1', buyer: { name: 'Almaty Trade Center' } }],
}
const APPOINTED = {
  id: 'a1', policy_id: POLICY, insurance_request_id: null, entity_id: 'broker', commission_pct: 12.5, agreement: 'БС-7', valid_from: null, ended_on: null,
  replaced_at: null, end_reason: null, party: { name: BROKER },
}
const LINE = {
  payment_id: 'm1', broker_id: 'broker', policy_id: POLICY, policy_number: 'TCI-2026-0001', payment_date: '2026-05-04', currency_code: 'USD',
  premium: 10000, commission_pct: 12.5, commission: 1250,
}
const ACCOUNT = {
  broker_id: 'broker', broker_name: BROKER, registration_number: '305', currency_code: 'USD', premium: 10000, commission: 1250, paid: 500, balance: 750, policies: 1, rate_uzs: 12000,
}
const PAID = { id: 'o1', entity_id: 'broker', currency_code: 'USD', amount: 500, paid_on: '2026-06-01', reference: 'PO-9', note: null, reverses_id: null }
const WRITES = /^(add_policy_payee|end_policy_payee|set_broker|record_broker_payment|reverse_broker_payment|pay_claim)$/

async function open(browser: Browser, width: number, role: DemoRole, path: string, over: Record<string, unknown> = {}) {
  const fixture = loadFixture(role)!
  const recorded = replay(fixture)
  const sent: { fn: string; body: Row }[] = []
  const context = await browser.newContext({ viewport: { width, height: 900 } })
  const seal = await sealNetwork(context)
  await stubBackend(context, {
    lang: 'ru',
    user: fixture.user,
    respond: (r) => {
      if (WRITES.test(r.resource)) {
        sent.push({ fn: r.resource, body: JSON.parse(r.body ?? '{}') as Row })
        return { json: 'x' }
      }
      if (r.resource in over) return { json: over[r.resource] }
      if (r.resource === 'policy_payees') return { json: [PAYEE] }
      if (r.resource === 'policy_brokers') return { json: [APPOINTED] }
      if (r.resource === 'v_broker_commissions') return { json: [LINE] }
      if (r.resource === 'v_broker_accounts') return { json: [ACCOUNT] }
      if (r.resource === 'broker_payments') return { json: [PAID] }
      if (r.resource === 'legal_entities' && !r.single && r.url.searchParams.get('order')) return { json: COMPANIES }
      if (r.resource === 'v_claims' || r.resource === 'v_claim_position') {
        const reply = recorded(r)
        if (!reply) return undefined
        const row = (Array.isArray(reply.json) ? reply.json[0] : reply.json) as Row
        const next = r.resource === 'v_claims' ? { ...row, status: 'approved' } : { ...row, approved_indemnity: 45000, paid_total: 0, outstanding_indemnity: 45000 }
        return { ...reply, json: r.single ? next : [next] }
      }
      return recorded(r)
    },
  })
  const page = await context.newPage()
  await page.goto(path)
  return { page, sent, done: async () => { expect(seal.violations()).toEqual([]); await context.close() } }
}

const shot = (page: Page, name: string) =>
  process.env.SHOT_DIR ? page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` }) : undefined
const fits = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)

for (const width of [1440, 390]) {
  test(`${width}px: the policy names its bank and its broker`, async ({ browser }) => {
    const { page, sent, done } = await open(browser, width, 'commercial', `/policies/${POLICY}?tab=parties`)
    const tab = page.locator('[data-parties]')
    await expect(tab.getByText('Almaty Trade Center')).toBeVisible()
    await expect(tab.getByText('12.5%')).toBeVisible()
    await fits(page)
    await shot(page, `parties-${width}`)

    await tab.getByRole('button', { name: 'Добавить' }).click()
    let dialog = page.getByRole('dialog')
    await dialog.getByRole('combobox').fill('Silk')
    await page.getByRole('option', { name: /Silk Road/ }).click()
    await dialog.getByText('Отдельные байеры').click()
    await dialog.getByRole('combobox', { name: 'Добавить байера' }).fill('Almaty')
    await page.getByRole('option', { name: /Almaty/ }).click()
    await expect(dialog.getByRole('button', { name: 'Назначить' })).toBeDisabled()
    await dialog.getByLabel('Документ об уступке').fill('Договор № 15')
    await shot(page, `parties-payee-${width}`)
    await dialog.getByRole('button', { name: 'Назначить' }).click()
    await expect(dialog).toHaveCount(0)
    expect(sent[0]).toMatchObject({ fn: 'add_policy_payee', body: { p_entity_id: 'bank', p_buyers: ['b1'], p_reference: 'Договор № 15' } })

    // Premium has come in, so a new percentage needs the day it starts.
    await tab.getByRole('button', { name: 'Изменить' }).click()
    dialog = page.getByRole('dialog')
    await dialog.getByRole('textbox', { name: /^Комиссия/ }).fill('60')
    await expect(dialog.getByText('Комиссия должна быть от 0 до 50%.')).toBeVisible()
    await dialog.getByRole('textbox', { name: /^Комиссия/ }).fill('10')
    await expect(dialog.getByRole('button', { name: 'Сохранить' })).toBeDisabled()
    await dialog.getByLabel('Изменение действует с').fill('01.07.2026')
    await shot(page, `parties-broker-${width}`)
    await dialog.getByRole('button', { name: 'Сохранить' }).click()
    await expect(dialog).toHaveCount(0)
    expect(sent[1].body).toMatchObject({ p_policy_id: POLICY, p_request_id: null, p_entity_id: 'broker', p_commission_pct: 10, p_from: '2026-07-01' })
    await done()
  })

  test(`${width}px: a broker's account is paid`, async ({ browser }) => {
    const { page, sent, done } = await open(browser, width, 'commercial', '/premium?view=brokers')
    await expect(page.getByText(BROKER).first()).toBeVisible()
    await fits(page)
    await shot(page, `brokers-${width}`)
    await page.getByText(BROKER).first().click()
    const card = page.getByRole('dialog')
    await expect(card.getByText('PO-9')).toBeVisible()
    await shot(page, `brokers-card-${width}`)
    await card.getByRole('button', { name: 'Записать выплату' }).click()
    const pay = page.getByRole('dialog').last()
    await pay.getByLabel('Платёжный документ').fill('PO-10')
    await pay.getByLabel('Сумма').fill('800')
    await expect(pay.getByText('Это больше, чем причитается брокеру.')).toBeVisible()
    await pay.getByLabel('Сумма').fill('750')
    await pay.getByRole('button', { name: 'Записать выплату' }).click()
    await expect.poll(() => sent.length).toBe(1)
    expect(sent[0].body).toMatchObject({ p_broker_id: 'broker', p_currency: 'USD', p_amount: 750, p_reference: 'PO-10' })
    await done()
  })

  test(`${width}px: a claim goes to the bank, past it only with a reason`, async ({ browser }) => {
    const due = { holder_id: 'h', holder_name: 'Samarkand Textile Export JSC', payee_id: 'bank', payee_name: BANK, reference: 'Договор уступки № 14', all_buyers: true, blocked: false }
    const { page, sent, done } = await open(browser, width, 'claims', `/claims/${CLAIM}?tab=money`, { claim_payee: due })
    await page.getByRole('button', { name: 'Внести выплату' }).first().click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('radio', { name: /Silk Road/ })).toBeChecked()
    await dialog.getByText(/^Весь остаток/).click()
    await shot(page, `claim-payee-${width}`)
    await dialog.getByText('Samarkand Textile Export JSC').click()
    const send = dialog.getByRole('button', { name: /^Внести выплату/ })
    await expect(send).toBeDisabled()
    await dialog.getByLabel('Почему платим страхователю').fill('Банк отказался от права письмом')
    await send.click()
    await expect(dialog).toHaveCount(0)
    expect(sent[0].body).toMatchObject({ p_payee_id: 'h', p_payee_reason: 'Банк отказался от права письмом' })
    await done()
  })

  test(`${width}px: sales names the broker on a submission; the portal shows no commission`, async ({ browser }) => {
    const sales = await open(browser, width, 'sales', `/requests/${REQUEST}`, { policy_brokers: [] })
    const line = sales.page.locator('[data-request-broker]')
    await line.getByRole('button', { name: 'Указать брокера' }).click()
    const dialog = sales.page.getByRole('dialog')
    await dialog.getByRole('combobox').fill('Registan')
    await sales.page.getByRole('option', { name: /Registan/ }).click()
    await dialog.getByRole('textbox', { name: /^Комиссия/ }).fill('8')
    await dialog.getByRole('button', { name: 'Сохранить' }).click()
    await expect(dialog).toHaveCount(0)
    expect(sales.sent[0].body).toMatchObject({ p_policy_id: null, p_request_id: REQUEST, p_commission_pct: 8, p_from: null })
    await sales.done()

    const parties = [
      { policy_id: POLICY, kind: 'payee', name: BANK, all_buyers: true, buyers: [], reference: 'x', valid_from: '2026-02-01' },
      { policy_id: POLICY, kind: 'broker', name: BROKER, all_buyers: true, buyers: [] },
    ]
    const portal = await open(browser, width, 'client', '/portal/policies', { client_policy_parties: parties })
    await expect(portal.page.getByText(`${BANK} · Весь полис`)).toBeVisible()
    await expect(portal.page.getByText(BROKER)).toBeVisible()
    await expect(portal.page.getByText('Комиссия')).toHaveCount(0)
    await fits(portal.page)
    await shot(portal.page, `parties-portal-${width}`)
    await portal.done()
  })
}
