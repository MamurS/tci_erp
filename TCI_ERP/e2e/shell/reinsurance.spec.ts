/**
 * Reinsurance (0109, 0113): its views, an account issued, paid and printed, a treaty's page, the treaty form filled
 * in by a person, a special acceptance asked from a buyer's row — at 1440 px
 * and on a phone, with nothing past the edge of the window. The arguments the
 * database gets are read back. The network is SEALED.
 */

import { expect, test } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'

import { loadFixture, replay } from '../layout/fixtures'
import { sealNetwork } from '../support/network'
import { stubBackend } from '../support/stub'

test.use({ launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined } })

type Row = Record<string, unknown>
const WIDTHS = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const

const PANEL = [
  { entity_id: 'r1', name: 'Alpenrueck Re AG', country_code: 'CH', share_pct: 60, is_lead: true },
  { entity_id: 'r2', name: 'Rheinfels Rueck SE', country_code: 'DE', share_pct: 40, is_lead: false },
]
const BASE = {
  basis: 'risks_attaching', period_from: '2026-01-01', period_to: '2026-12-31', currency_code: 'USD', cession_pct: null,
  max_buyer_liability: null, commission_pct: null, sl_attachment_pct: null, sl_limit_pct: null, max_payment_terms_days: null,
  excluded_countries: [], reference: 'QS-1', notes: null, terminated_on: null, termination_reason: null, participants: PANEL,
  layers: [], commission_uzs: null, net_premium_uzs: null, net_losses_uzs: null, missing_rates: 0,
}
const TREATIES: Row[] = [
  {
    ...BASE, id: 'qs', treaty_number: 'RT-2026-0001', name: 'Quota share 2026', kind: 'quota_share', status: 'active', state: 'active',
    cession_pct: 40, max_buyer_liability: 250000, commission_pct: 27.5, excluded_countries: ['RU', 'BY'],
    ceded_premium_uzs: 524040000, commission_uzs: 144111000, ceded_losses_uzs: 0,
  },
  {
    ...BASE, id: 'sl', treaty_number: 'RT-2026-0003', name: 'Stop loss 2027', kind: 'stop_loss', basis: 'losses_occurring', status: 'draft',
    state: 'draft', reference: null, sl_attachment_pct: 90, sl_limit_pct: 60, participants: [PANEL[0]!], ceded_premium_uzs: null, ceded_losses_uzs: 0,
  },
]
const buyer = (over: Row): Row => ({
  entity_id: 'b1', entity_name: 'Caspian Construction LLP', country_code: 'KZ', limits_count: 1, policies_count: 1, gross_uzs: 3415500000,
  quota_share_uzs: 1265000000, excess_uzs: 0, net_uzs: 2150500000, over_capacity_uzs: 253000000, excluded_uzs: 0, exclusion: null,
  unattached_uzs: 0, missing_rates: 0, needs_acceptance: true, ...over,
})
const BUYERS = [
  buyer({ entity_id: 'b2', entity_name: 'Hamburg Metals GmbH', country_code: 'DE', net_uzs: 3877500000, over_capacity_uzs: 0, needs_acceptance: false }),
  buyer({}),
]
const CLAIMS: Row[] = [
  {
    claim_id: 'c1', claim_number: 'CL-2026-0001', policy_number: 'TCI-2026-0001', entity_id: 'b1', entity_name: 'Caspian Construction LLP',
    status: 'approved', currency_code: 'USD', loss_date: '2026-06-01', incurred: 100000, qs_incurred: 40000, xl_incurred: 0, net_incurred: 60000, rate_uzs: 11385,
  },
]

const SHARES = [
  { entity_id: 'r1', name: 'Alpenrueck Re AG', country_code: 'CH', share_pct: 60, is_lead: true, balance: -21840, paid: 0, outstanding: -21840 },
  { entity_id: 'r2', name: 'Rheinfels Rueck SE', country_code: 'DE', share_pct: 40, is_lead: false, balance: -14560, paid: -14560, outstanding: 0 },
]
const ACCOUNT: Row = {
  id: 'a1', account_number: 'RA-2026-0001', treaty_id: 'qs', treaty_number: 'RT-2026-0001', treaty_name: 'Quota share 2026', kind: 'quota_share',
  treaty_reference: 'QS-1', period_from: '2026-01-01', period_to: '2026-03-31', currency_code: 'USD', due_on: '2026-05-01', note: null,
  bordereaux: {
    risks: [{ policy_number: 'TCI-2026-0001', policyholder: 'Samarkand Textile', buyer: 'Caspian Construction LLP', country_code: 'KZ', limit: 150000,
      currency_code: 'USD', insured_percentage: 90, payment_terms_days: 60, liability: 135000, ceded: 54000 }],
    losses: [{ claim_number: 'CL-2026-0001', policy_number: 'TCI-2026-0001', buyer: 'Caspian Construction LLP', loss_date: '2026-02-01', status: 'approved',
      currency_code: 'USD', incurred: 200000, paid: 100000, outstanding: 100000, recovered: 0, share: 80000 }],
  },
  issued_at: '2026-04-01T08:00:00Z', cancelled_at: null, cancel_reason: null, premium: 4800, commission: 1200, claims_paid: 40000, recoveries: 0, other: 0,
  balance: -36400, paid: -14560, outstanding: -21840, shares: SHARES, state: 'overdue', may_cancel: false,
}
const item = (over: Row): Row => ({
  id: String(over.item), policy_id: 'p1', claim_id: null, entity_id: 'h1', policy_number: 'TCI-2026-0001', claim_number: null, entity_name: 'Samarkand Textile',
  description: null, currency_code: 'USD', previous: 0, rate: 1, ...over,
})
const LINES = [
  item({ item: 'premium', to_date: 4800, amount: 4800, amount_treaty: 4800 }),
  item({ item: 'commission', to_date: 1200, amount: 1200, amount_treaty: 1200 }),
  item({ item: 'claim_paid', claim_id: 'c1', claim_number: 'CL-2026-0001', entity_name: 'Caspian Construction LLP', to_date: 40000, amount: 40000, amount_treaty: 40000 }),
]

async function open(browser: Browser, size: (typeof WIDTHS)[number], path: string) {
  const fixture = loadFixture('commercial')!
  const recorded = replay(fixture)
  const sent: { fn: string; body: Row }[] = []
  const context = await browser.newContext({ viewport: size })
  await sealNetwork(context)
  await stubBackend(context, {
    lang: 'ru',
    user: fixture.user,
    respond: (r) => {
      if (r.resource === 'reinsurance_next_period') return { json: [{ period_from: '2026-04-01', period_to: '2026-06-30' }] }
      if (r.resource === 'reinsurance_account_items') return { json: LINES }
      if (r.resource === 'v_reinsurance_accounts') return { json: [ACCOUNT] }
      if (r.resource === 'v_reinsurance_account_lines') return { json: LINES }
      if (r.resource === 'v_reinsurance_payments')
        return {
          json: [{ id: 'y1', account_id: 'a1', entity_id: 'r2', entity_name: 'Rheinfels Rueck SE', amount: 14560, paid_on: '2026-04-20', reference: 'SWIFT 7', reverses_id: null, reversed: false }],
        }
      if (r.resource === 'v_reinsurance_accounts_due')
        return {
          json: [{ treaty_id: 'qs', treaty_number: 'RT-2026-0001', treaty_name: 'Quota share 2026', kind: 'quota_share', currency_code: 'USD', period_from: '2026-04-01', period_to: '2026-06-30', send_by: '2026-07-30' }],
        }
      if (r.rpc && /reinsurance/.test(r.resource)) {
        sent.push({ fn: r.resource, body: JSON.parse(r.body ?? '{}') as Row })
        return { json: { id: 'qs' } }
      }
      if (r.resource === 'v_reinsurance_treaties') return { json: TREATIES }
      if (r.resource === 'v_reinsurance_buyers') return { json: BUYERS }
      if (r.resource === 'v_reinsurance_claims') return { json: CLAIMS }
      if (r.resource === 'v_reinsurance_acceptances') return { json: [] }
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
const shot = async (page: Page, name: string) => {
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` })
}

for (const size of WIDTHS) {
  test(`the views and a treaty at ${size.width}px`, async ({ browser }) => {
    const { context, page } = await open(browser, size, '/reinsurance')
    await expect(page.getByText('Quota share 2026')).toBeVisible()
    await expect(page.getByText('40.0% риска, до 250,000 USD на байера')).toBeVisible()
    await fits(page)
    await shot(page, `ri-treaties-${size.width}`)

    await page.getByRole('tab', { name: 'Удержание по байерам' }).click()
    // The buyer that needs a decision comes first, although another one is larger.
    await expect(page.locator('tbody tr').first()).toContainText('Caspian Construction LLP')
    await expect(page.locator('tbody tr').first()).toContainText('Сверх ёмкости')
    await fits(page)
    await shot(page, `ri-buyers-${size.width}`)

    await page.getByRole('tab', { name: 'Доли в претензиях' }).click()
    await expect(page.locator('tbody tr').first()).toContainText('60,000.00')
    await fits(page)

    await page.goto('/reinsurance/qs')
    await expect(page.getByRole('heading', { name: 'Quota share 2026' })).toBeVisible()
    await expect(page.getByText('Беларусь')).toBeVisible()
    await fits(page)
    await shot(page, `ri-treaty-${size.width}`)

    // A draft says what it still lacks, and cannot be activated yet.
    await page.goto('/reinsurance/sl')
    await expect(page.getByText('доли должны давать 100%')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Ввести в действие' })).toBeDisabled()
    await context.close()
  })

  test(`a new treaty and a special acceptance at ${size.width}px`, async ({ browser }) => {
    const { context, page, sent } = await open(browser, size, '/reinsurance')
    await page.getByRole('button', { name: 'Новый договор' }).click()
    const form = page.getByRole('dialog')
    await expect(form.getByRole('button', { name: 'Сохранить черновик' })).toBeDisabled()
    await form.getByLabel('Название').fill('Квота 2027')
    await form.getByLabel('Доля перестраховщиков').fill('40')
    await form.getByLabel('Ёмкость на байера').fill('1000000')
    // One buyer half above the capacity: 40% of 1,000,000 is taken, the rest stays.
    await expect(form.locator('[data-treaty-meaning]')).toContainText('400,000 USD')
    await expect(form.locator('[data-treaty-meaning]')).toContainText('1,100,000 USD')
    await expect(form).toContainText('назвать перестраховщиков')
    await fits(page)
    await shot(page, `ri-form-${size.width}`)
    await form.getByRole('button', { name: 'Сохранить черновик' }).click()
    await expect(page).toHaveURL(/\/reinsurance\/qs$/)
    expect(sent[0]?.fn).toBe('save_reinsurance_treaty')
    expect(sent[0]?.body).toMatchObject({
      p_id: null,
      p_terms: { name: 'Квота 2027', kind: 'quota_share', basis: 'risks_attaching', cession_pct: 40, max_buyer_liability: 1000000, commission_pct: null },
      p_participants: [],
      p_layers: [],
    })

    await page.goto('/reinsurance?view=buyers')
    await page.getByRole('button', { name: 'Особый акцепт' }).click()
    const ask = page.getByRole('dialog')
    await expect(ask).toContainText('Caspian Construction LLP')
    await ask.getByLabel('Принятая сумма').fill('400000')
    await ask.getByLabel('Подтверждение перестраховщиков').fill('Письмо 12')
    await fits(page)
    await shot(page, `ri-accept-${size.width}`)
    await ask.getByRole('button', { name: 'Записать акцепт' }).click()
    await expect(ask).toHaveCount(0)
    expect(sent.at(-1)).toMatchObject({
      fn: 'add_reinsurance_acceptance',
      body: { p_treaty_id: 'qs', p_entity_id: 'b1', p_max_liability: 400000, p_currency: 'USD', p_valid_to: '2026-12-31', p_reference: 'Письмо 12' },
    })
    await context.close()
  })

  test(`an account issued, paid and printed at ${size.width}px`, async ({ browser }) => {
    const { context, page, sent } = await open(browser, size, '/reinsurance?view=accounts')
    await expect(page.getByText('отправить до')).toBeVisible()
    await expect(page.locator('tbody tr').first()).toContainText('RA-2026-0001')
    await expect(page.locator('tbody tr').first()).toContainText('платят нам')
    await fits(page)
    await shot(page, `ri-accounts-${size.width}`)

    await page.getByRole('button', { name: 'Подготовить счёт' }).click()
    const form = page.getByRole('dialog')
    const balance = form.locator('[data-account-balance]')
    await expect(balance).toContainText('36,400.00 USD')
    await form.getByRole('button', { name: 'Добавить строку' }).click()
    await form.getByLabel('За что').fill('Банковские расходы')
    await expect(form.getByRole('button', { name: 'Выставить счёт' })).toBeDisabled()
    await form.getByLabel('Сумма').fill('-500')
    await expect(balance).toContainText('36,900.00 USD')
    await expect(balance).toContainText('22,140.00 USD')
    await fits(page)
    await shot(page, `ri-issue-${size.width}`)
    await form.getByRole('button', { name: 'Выставить счёт' }).click()
    await expect(form).toHaveCount(0)
    expect(sent.at(-1)).toMatchObject({
      fn: 'issue_reinsurance_account',
      body: { p_treaty_id: 'qs', p_to: '2026-06-30', p_other: [{ description: 'Банковские расходы', amount: -500 }] },
    })

    await page.goto('/reinsurance/accounts/a1')
    await expect(page.getByRole('heading', { name: 'RA-2026-0001' })).toBeVisible()
    await expect(page.getByText('Бордеро рисков')).toBeVisible()
    await fits(page)
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/ri-account-${size.width}.png`, fullPage: true })
    await page.getByRole('button', { name: 'Записать оплату' }).click()
    const pay = page.getByRole('dialog')
    await expect(pay.getByLabel('Сумма')).toHaveValue('21,840')
    await pay.getByLabel('Сумма').fill('30000')
    await expect(pay).toContainText('Сумма больше, чем осталось оплатить.')
    await pay.getByLabel('Сумма').fill('21840')
    await pay.getByLabel('Платёжный документ').fill('SWIFT 9')
    await fits(page)
    await shot(page, `ri-pay-${size.width}`)
    await pay.getByRole('button', { name: 'Записать оплату' }).click()
    await expect(pay).toHaveCount(0)
    expect(sent.at(-1)).toMatchObject({ fn: 'record_reinsurance_payment', body: { p_account_id: 'a1', p_entity_id: 'r1', p_amount: 21840, p_reference: 'SWIFT 9' } })

    // The document is in English unless another language is asked for.
    await page.goto('/reinsurance/accounts/a1/print')
    await expect(page.getByRole('heading', { name: 'Technical account RA-2026-0001' })).toBeVisible()
    await expect(page.getByText('due from the reinsurers')).toBeVisible()
    await fits(page)
    await shot(page, `ri-print-${size.width}`)
    await context.close()
  })
}
