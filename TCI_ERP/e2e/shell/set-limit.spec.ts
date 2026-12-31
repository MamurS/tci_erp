/**
 * «Задать лимит» (0134): the credit underwriter sets a buyer's limit from the
 * company card — the policy first, then the amount — within authority, beyond
 * it, and where a request is open already. 1440 px and a phone, network SEALED.
 */

import { expect, test } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'

import { loadFixture, replay } from '../layout/fixtures'
import { sealNetwork } from '../support/network'
import { stubBackend } from '../support/stub'

test.use({ launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined } })

type Row = Record<string, unknown>
const BUYER = '99999999-0000-4000-8000-000000000a01'
const policy = (n: number, holder: string): Row => ({
  id: `99999999-0000-4000-8000-00000000000${n}`, entity_id: `99999999-0000-4000-8000-0000000000b${n}`, policy_number: `TCI-2026-000${n}`,
  status: 'active', currency_code: 'USD', max_payment_terms_days: 90, created_at: '2026-10-01T00:00:00Z', renewed_from_id: null,
  inception_date: '2026-10-01', expiry_date: '2027-09-30', legal_entities: { name: holder, country_code: 'UZ' },
})
const POLICIES = [policy(1, 'Samarkand Textile Export JSC'), policy(2, 'Tashkent Pharma Distribution LLC'), policy(3, 'Navoi Chemicals')]
const REQUEST: Row = {
  id: '99999999-0000-4000-8000-0000000000c2', policy_id: POLICIES[1].id, entity_id: BUYER, requested_amount: 60000, currency_code: 'USD',
  status: 'submitted', requested_by: 'x', own_initiative: false, created_at: '2026-12-20T00:00:00Z', insurance_request_id: null,
  policies: { policy_number: 'TCI-2026-0002', currency_code: 'USD', entity_id: 'x', legal_entities: { name: 'Tashkent Pharma Distribution LLC' } },
  legal_entities: { name: 'Buyer' }, insurance_requests: null,
}
const DECISION: Row = {
  id: 'd1', request_id: '99999999-0000-4000-8000-0000000000c1', outcome: 'approved', approved_amount: 100000, currency_code: 'USD',
  valid_from: '2026-10-05', valid_until: null, decided_at: '2026-10-05T08:00:00Z', lifecycle: 'effective', stage: 'credit',
  comment: null, system_reason_key: null,
  decision_conditions: [{ id: 'k1', decision_id: 'd1', condition_type: 'reporting', description: 'Отчётность раз в квартал' }],
  credit_limit_requests: { policy_id: POLICIES[0].id, entity_id: BUYER, own_initiative: true, policies: { policy_number: 'TCI-2026-0001', legal_entities: { name: 'Samarkand Textile Export JSC' } }, insurance_requests: null },
}
const LIMIT: Row = { ...DECISION, decision_id: 'd1', credit_decision_id: 'd1', policy_id: POLICIES[0].id, entity_id: BUYER, payment_terms_days: 60 }

async function open(browser: Browser, width: number, answer: Row, authority = 5_000_000_000) {
  const fixture = loadFixture('credit')!
  const recorded = replay(fixture)
  const sent: Row[] = []
  const context = await browser.newContext({ viewport: { width, height: 900 } })
  const seal = await sealNetwork(context)
  await stubBackend(context, {
    lang: 'ru',
    user: fixture.user,
    respond: (r) => {
      if (r.resource === 'legal_entities' && r.url.searchParams.get('id') === `eq.${BUYER}`) {
        return { json: { id: BUYER, name: 'Izmir Trading House Anonim Sirketi', country_code: 'TR', registration_number: '123', industry_id: null, created_at: '2026-01-01T00:00:00Z', countries: { name_en: 'Turkey', name_ru: 'Турция', name_uz: 'Turkiya' }, industries: null, financial_statements: [] } }
      }
      if (r.resource === 'v_entity_roles') {
        const roles = { entity_id: BUYER, is_policyholder: false, is_buyer: true, is_prospect: false }
        return { json: r.url.searchParams.has('entity_id') ? roles : [roles] }
      }
      if (r.resource === 'policies') return { json: POLICIES }
      if (r.resource === 'credit_limit_requests') return { json: [REQUEST] }
      if (r.resource === 'credit_limit_decisions') return { json: [DECISION] }
      if (r.resource === 'v_effective_limits') return { json: [LIMIT] }
      if (r.resource === 'my_authority_uzs') return { json: authority }
      if (r.resource === 'fx_rates') return { json: [{ currency_code: 'USD', rate_date: '2026-12-01', rate_to_uzs: 12000, source: 'cbu' }] }
      if (r.resource === 'set_buyer_limit') {
        sent.push(JSON.parse(r.body || '{}') as Row)
        return { json: answer }
      }
      return recorded(r)
    },
  })
  const page = await context.newPage()
  await page.goto(`/entities/${BUYER}?tab=limits`)
  return { page, sent, done: async () => { expect(seal.violations()).toEqual([]); await context.close() } }
}

const shot = (page: Page, name: string) =>
  process.env.SHOT_DIR ? page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` }) : undefined

for (const width of [1440, 390]) {
  test(`${width}px: the policy, then the amount; decided within authority`, async ({ browser }) => {
    const { page, sent, done } = await open(browser, width, { result: 'decided', decision_id: 'd2', grade_band: 'B' })
    await expect(page.getByRole('main').getByText('Samarkand Textile Export JSC').first()).toBeVisible()
    await shot(page, `setlimit-tab-${width}`)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)

    await page.getByRole('button', { name: 'Задать лимит' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('radio', { name: /Samarkand Textile/ }).click()
    // no recommended limit to propose: the limit in force is there to change,
    // the reasons are drafted, and cleared one is asked for
    await expect(dialog.getByLabel('Почему')).not.toHaveValue('')
    await dialog.getByRole('button', { name: 'Очистить' }).click()
    await expect(dialog.getByRole('button', { name: 'Продлить 100' })).toBeDisabled()
    await dialog.getByText(/\+25%/).click()
    await dialog.getByLabel('Почему').fill('Платит в срок третий год.')
    await shot(page, `setlimit-form-${width}`)
    const save = dialog.getByRole('button', { name: /Повысить до 125/ })
    await expect(save).toBeEnabled()
    expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    await save.click()
    await expect(dialog).toBeHidden()
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ p_policy_id: POLICIES[0].id, p_amount: 125000, p_payment_terms: 60, p_validate: false, p_valid_until: null })
    // what is agreed today is carried, not dropped
    expect(sent[0].p_conditions).toEqual([{ condition_type: 'reporting', description: 'Отчётность раз в квартал' }])
    await done()
  })
}

test('beyond authority the one thing to do is to send it on', async ({ browser }) => {
  const { page, sent, done } = await open(browser, 1440, { result: 'on_validation' }, 1000)
  await page.getByRole('table').getByRole('button', { name: 'Изменить', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Почему').fill('Рост продаж.')
  await expect(dialog.getByRole('button', { name: 'Отправить на валидацию' })).toBeEnabled()
  await expect(dialog.getByRole('button', { name: /Продлить/ })).toHaveCount(0)
  expect(sent).toHaveLength(0)
  await done()
})

test('a policy with an open request leads to it', async ({ browser }) => {
  const { page, done } = await open(browser, 1440, {})
  await page.getByRole('button', { name: 'Задать лимит' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('radio', { name: /Tashkent Pharma/ }).click()
  await expect(dialog.getByRole('link', { name: 'Открыть заявку' })).toHaveAttribute('href', `/limits/${REQUEST.id}`)
  await shot(page, 'setlimit-open-request')
  await done()
})
