/**
 * Money for a policyholder under sanctions (0148): the claims desk asks, each
 * director answers, and the payment is then exactly the amount allowed; the
 * premium refund goes the same way. 1440 px and a phone; the network SEALED.
 */

import { expect, test } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'

import { loadFixture, replay } from '../layout/fixtures'
import type { DemoRole } from '../layout/screens'
import { sealNetwork } from '../support/network'
import { stubBackend } from '../support/stub'
import type { UserRole } from '../../src/lib/roles'

test.use({ launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined } })

type Row = Record<string, unknown>
const CLAIM = '9a90d627-4adf-4bc9-a5ce-a476c95fca4b'
const FLAG = { regime: 'ofac', source: 'OFAC SDN', reference: null, effective_from: '2026-11-02', scope: 'entity' }
const PERMIT = {
  id: 'pp1', kind: 'claim', claim_id: CLAIM, claim_number: 'CL-2026-0001', policy_id: 'p1', policy_number: 'TCI-2026-0001', entity_id: 'e1',
  entity_name: 'Samarkand Textile Export JSC', block: 'company', amount: 42000, currency_code: 'USD',
  reason: 'Полис заключён до введения санкций; юрист подтвердил, что выплата допустима.', requested_by: 'someone', requester: 'Акмал Рашидов',
  requested_at: '2026-12-28T06:00:00Z', status: 'requested', closed_at: null, flags: [FLAG], answers: [],
}
const ANSWER = { role: 'finance_director', user_id: 'other', person: 'Зарина Абдуллаева', allowed: true, reason: 'Средства в резерве есть.', answered_at: '2026-12-28T09:00:00Z' }
const DONE = { ...PERMIT, id: 'pp2', claim_number: 'CL-2026-0002', status: 'refused', closed_at: '2026-12-20T00:00:00Z', answers: [{ ...ANSWER, allowed: false, reason: 'Нет заключения юриста.' }] }
const WRITES = /^(request_payment_permit|answer_payment_permit|cancel_payment_permit|pay_claim|record_premium_refund)$/

async function open(browser: Browser, width: number, role: DemoRole, path: string, over: Record<string, unknown> = {}, as?: UserRole) {
  const fixture = loadFixture(role)!
  const recorded = replay(fixture)
  const sent: { fn: string; body: Row }[] = []
  const context = await browser.newContext({ viewport: { width, height: 900 } })
  const seal = await sealNetwork(context)
  await stubBackend(context, {
    lang: 'ru',
    ...(as ? { roles: [as] } : { user: fixture.user }),
    respond: (r) => {
      if (WRITES.test(r.resource)) {
        sent.push({ fn: r.resource, body: JSON.parse(r.body ?? '{}') as Row })
        return { json: 'x' }
      }
      if (r.resource in over) return { json: over[r.resource] }
      if (r.resource === 'payment_permit_list') return { json: [{ ...PERMIT, answers: [ANSWER] }, DONE] }
      if (as && r.resource === 'user_roles') return undefined
      const reply = recorded(r)
      if (r.resource === 'v_claims' && reply) {
        const row = { ...((Array.isArray(reply.json) ? reply.json[0] : reply.json) as Row), status: 'approved', approved_indemnity: 42000, indemnity_trace: { steps: [], claimed_amount: 42000, claimable_amount: 42000, covered_amount: 42000, uncovered_amount: 0, fully_covered: true, payable: 42000 } }
        return { ...reply, json: r.single ? row : [row] }
      }
      if (r.resource === 'v_claim_position' && reply) {
        const row = { ...((Array.isArray(reply.json) ? reply.json[0] : reply.json) as Row), approved_indemnity: 42000, paid_total: 0, outstanding_indemnity: 42000 }
        return { ...reply, json: r.single ? row : [row] }
      }
      return reply
    },
  })
  const page = await context.newPage()
  await page.goto(path)
  return { page, sent, done: async () => { expect(seal.violations()).toEqual([]); await context.close() } }
}

const shot = (page: Page, name: string, fullPage = false) =>
  process.env.SHOT_DIR ? page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, fullPage }) : undefined
const fits = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
const clearance = (openPermit: Row | null, over: Row = {}) => ({ payment_clearance: { block: 'company', pending: false, entity_id: 'e1', open: openPermit, ...over } })

for (const width of [1440, 390]) {
  test(`${width}px: a director reads who asks and what the other said, and answers`, async ({ browser }) => {
    const { page, sent, done } = await open(browser, width, 'claims', '/permits', {}, 'general_director')
    const card = page.locator('[data-permit="requested"]')
    await expect(card.getByText('Средства в резерве есть.')).toBeVisible()
    await expect(card.getByText(/OFAC SDN/)).toBeVisible()
    await expect(page.getByText('CL-2026-0002')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Отменить запрос' })).toHaveCount(0)
    await fits(page)
    await shot(page, `permit-list-${width}`)

    await card.getByRole('button', { name: 'Ответить' }).click()
    const dialog = page.getByRole('dialog')
    const send = dialog.getByRole('button', { name: 'Разрешить выплату', exact: true })
    await expect(send).toBeDisabled()
    await dialog.getByText('Деньги уйдут, если разрешит и второй директор').click()
    await dialog.getByLabel('Обоснование').fill('Заключение юриста прочитал.')
    await shot(page, `permit-answer-${width}`)
    await send.click()
    await expect(dialog).toHaveCount(0)
    expect(sent).toEqual([{ fn: 'answer_payment_permit', body: { p_permit_id: 'pp1', p_allow: true, p_reason: 'Заключение юриста прочитал.' } }])

    await page.getByRole('tab', { name: 'Завершённые' }).or(page.getByRole('button', { name: 'Завершённые' })).first().click()
    await expect(page.getByText('Нет заключения юриста.')).toBeVisible()
    await done()
  })

  test(`${width}px: the claims desk asks for both directors instead of paying`, async ({ browser }) => {
    const { page, sent, done } = await open(browser, width, 'claims', `/claims/${CLAIM}`, clearance(null))
    const gate = page.locator('[data-payment-gate="needed"]')
    await expect(gate.getByText('Страхователь под санкциями: выплата запрещена')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Внести выплату' })).toHaveCount(0)
    await fits(page)
    await gate.scrollIntoViewIfNeeded()
    await shot(page, `permit-gate-${width}`)
    await gate.getByRole('button', { name: 'Запросить разрешение директоров' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('Почему нужно заплатить').fill('Полис заключён до санкций.')
    await shot(page, `permit-ask-${width}`)
    await dialog.getByRole('button', { name: 'Отправить обоим директорам' }).click()
    await expect(dialog).toHaveCount(0)
    expect(sent[0]).toEqual({ fn: 'request_payment_permit', body: { p_claim_id: CLAIM, p_policy_id: null, p_amount: 42000, p_reason: 'Полис заключён до санкций.' } })
    await done()
  })
}

test('once both allowed it, the payment is that amount and no other', async ({ browser }) => {
  const allowed = { ...PERMIT, status: 'approved', amount: 12500, answers: [ANSWER, { ...ANSWER, role: 'general_director', user_id: 'g' }] }
  const { page, sent, done } = await open(browser, 1440, 'claims', `/claims/${CLAIM}`, clearance(allowed))
  const gate = page.locator('[data-payment-gate="allowed"]')
  await gate.getByRole('button').click()
  const dialog = page.getByRole('dialog')
  const amount = dialog.getByRole('textbox', { name: 'Сумма' })
  await expect(amount).toHaveValue('12,500')
  await expect(amount).toBeDisabled()
  await dialog.getByRole('button', { name: /12.500/ }).click()
  await expect(dialog).toHaveCount(0)
  expect(sent[0]).toMatchObject({ fn: 'pay_claim', body: { p_claim_id: CLAIM, p_amount: 12500 } })
  await done()
})

test('an unreviewed match stops the payment, and no permit is offered', async ({ browser }) => {
  const { page, done } = await open(browser, 1440, 'claims', `/claims/${CLAIM}`, clearance(null, { block: null, pending: true }))
  await expect(page.locator('[data-payment-gate="pending"]').getByRole('link', { name: 'Открыть совпадение' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Запросить разрешение директоров' })).toHaveCount(0)
  await done()
})

test('a premium refund asks the same way', async ({ browser }) => {
  const { page, sent, done } = await open(browser, 1440, 'commercial', '/premium', {
    ...clearance(null),
    v_premium_receivables: [], v_additional_premium: [], premium_followups: [], v_premium_statements: [],
    v_premium_to_return: [{ policy_id: 'p3', policy_number: 'TCI-2026-0003', policy_status: 'annulled', entity_id: 'e1', entity_name: 'Samarkand Textile', currency_code: 'EUR', credit: 1500, rate_uzs: 13000 }],
  })
  await page.getByRole('button', { name: /возврат/i }).first().click()
  await page.getByRole('dialog').getByRole('button', { name: 'Запросить разрешение директоров' }).click()
  const ask = page.getByRole('dialog').last()
  await ask.getByLabel('Почему нужно заплатить').fill('Полис аннулирован, премия чужая.')
  await ask.getByRole('button', { name: 'Отправить обоим директорам' }).click()
  await expect.poll(() => sent[0]).toEqual({ fn: 'request_payment_permit', body: { p_claim_id: null, p_policy_id: 'p3', p_amount: 1500, p_reason: 'Полис аннулирован, премия чужая.' } })
  await done()
})
