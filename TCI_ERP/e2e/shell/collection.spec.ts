/**
 * Debt collection (0142): the list of «Претензии», the case with its steps,
 * plan and costs, opening one from a claim, and what the portal shows.
 * 1440 px and a phone; the network is SEALED.
 */

import { expect, test } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'

import { loadFixture, replay } from '../layout/fixtures'
import type { DemoRole } from '../layout/screens'
import { sealNetwork } from '../support/network'
import { stubBackend } from '../support/stub'

test.use({ launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined } })

type Row = Record<string, unknown>
const CLAIM = '9a90d627-4adf-4bc9-a5ce-a476c95fca4b'
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)
const ru = (iso: string) => iso.split('-').reverse().join('.')
const CASE = {
  id: 'k1', case_number: 'COL-2026-0001', policy_id: 'p1', policy_number: 'TCI-2026-0001', policyholder_id: 'h1',
  policyholder_name: 'Samarkand Textile Export JSC', entity_id: 'e1', debtor_name: 'Almaty Trade Center', debtor_country: 'KZ',
  overdue_notification_id: 'n1', claim_id: null, claim_number: null, currency_code: 'USD', stage: 'amicable', conducted_by: 'agent',
  agent_entity_id: 'a1', agent_name: 'Adolat Legal Partners MChJ', agent_terms: '8% от взысканного', first_due_on: day(-1030), limitation_on: day(65),
  next_action: 'Позвонить о втором платеже', next_on: day(3), court_reference: null, opened_at: `${day(-30)}T08:00:00Z`, outcome: null,
  close_note: null, closed_at: null, debt: 64000, collected: 16000, remaining: 48000, costs: 1200, costs_open: 1200, last_step_on: day(-13),
  plan_id: 'pl1', plan_agreed_on: day(-20), plan_total: 64000, plan_paid: 16000, plan_missed: 16000, plan_next_on: day(-3),
  plan_next_amount: 16000, rate_uzs: 12000,
}
const CLOSED = { ...CASE, id: 'k2', case_number: 'COL-2026-0002', debtor_name: 'Bishkek Agro', outcome: 'uncollectable', close_note: 'Ликвидирован', closed_at: `${day(-2)}T08:00:00Z` }
const step = (id: string, kind: string, on: number, over: Row = {}) => ({ id, case_id: 'k1', kind, happened_on: day(on), note: null, amount: null, shared: false, detail: {}, created_at: `${day(on)}T08:00:00Z`, ...over })
const STEPS = [
  step('s4', 'debtor_paid', -13, { amount: 16000, shared: true }),
  step('s3', 'plan', -20, { shared: true, detail: { payments: 4, total: 64000 } }),
  step('s2', 'call', -24, { note: 'Финансовый директор просит время до конца сезона.' }),
  step('s1', 'opened', -30, { shared: true, detail: { conducted_by: 'agent' } }),
]
const PLAN = [-14, -3, 25, 55].map((n, i) => ({ plan_id: 'pl1', sequence: i + 1, due_on: day(n), amount: 16000 }))
const COST = { id: 'c1', case_id: 'k1', kind: 'court_fee', amount: 1200, currency_code: 'USD', case_amount: 1200, paid_on: day(-5), reference: 'PO-31', note: null, reverses_id: null }
const WRITES = /^(open_collection|record_collection_step|agree_collection_plan|record_collection_cost|close_collection|set_collection_\w+|record_recovery)$/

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
        return { json: 'k1' }
      }
      if (r.resource in over) return { json: over[r.resource] }
      if (r.resource === 'v_collection_cases') return { json: [CLOSED, CASE] }
      if (r.resource === 'collection_steps') return { json: STEPS }
      if (r.resource === 'collection_costs') return { json: [COST] }
      if (r.resource === 'collection_plan_payments') return { json: PLAN }
      return recorded(r)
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

for (const width of [1440, 390]) {
  test(`${width}px: the list says what needs action, and a row opens the case`, async ({ browser }) => {
    const { page, done } = await open(browser, width, 'claims', '/claims?view=collection')
    await expect(page.getByText('Almaty Trade Center')).toBeVisible()
    await expect(page.getByText('Истекает срок давности', { exact: true })).toBeVisible()
    await expect(page.getByText('Bishkek Agro')).toHaveCount(0)
    await fits(page)
    await shot(page, `col-list-${width}`)
    await page.getByRole('button', { name: 'Закрытые' }).click()
    await expect(page.getByText('Bishkek Agro')).toBeVisible()
    await page.getByRole('button', { name: 'В работе' }).click()
    await page.getByText('Almaty Trade Center').click()
    await expect(page).toHaveURL(/\/claims\/collection\/k1$/)
    await done()
  })

  test(`${width}px: a step is recorded and a plan agreed`, async ({ browser }) => {
    const { page, sent, done } = await open(browser, width, 'claims', '/claims/collection/k1')
    await expect(page.getByText('Финансовый директор просит время до конца сезона.')).toBeVisible()
    await expect(page.locator('[data-collection-plan]').getByText('Просрочен')).toBeVisible()
    await fits(page)
    await shot(page, `col-case-${width}`, true)

    await page.getByRole('button', { name: 'Записать шаг' }).click()
    let dialog = page.getByRole('dialog')
    await dialog.getByText('Должник заплатил страхователю').click()
    await dialog.getByRole('textbox', { name: /^Сумма/ }).fill('50000')
    await expect(dialog.getByText('Это больше, чем осталось взыскать.')).toBeVisible()
    await dialog.getByText('Иск подан').click()
    await expect(dialog.getByRole('combobox', { name: 'Этап после этого' })).toHaveValue('legal')
    await dialog.getByRole('textbox', { name: /^Номер дела в суде/ }).fill('4-1001/26')
    await dialog.getByRole('checkbox').check()
    await dialog.getByRole('textbox', { name: /^Что дальше/ }).fill('Первое заседание')
    await dialog.getByRole('textbox', { name: 'До какого дня' }).fill(ru(day(20)))
    await shot(page, `col-step-${width}`)
    await dialog.getByRole('button', { name: 'Записать', exact: true }).click()
    await expect(dialog).toHaveCount(0)
    expect(sent[0]).toMatchObject({
      fn: 'record_collection_step',
      body: { p_kind: 'lawsuit', p_stage: 'legal', p_reference: '4-1001/26', p_shared: true, p_amount: null, p_next_action: 'Первое заседание', p_next_on: day(20) },
    })

    await page.getByRole('button', { name: 'Заменить план' }).click()
    dialog = page.getByRole('dialog')
    await dialog.getByRole('textbox', { name: 'Первый платёж' }).fill(ru(day(10)))
    await dialog.getByRole('textbox', { name: 'Сумма платежа 1' }).fill('17000')
    await expect(dialog.getByText('План больше, чем осталось взыскать.')).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Сохранить план' })).toBeDisabled()
    await dialog.getByRole('textbox', { name: 'Сумма платежа 1' }).fill('15000')
    await shot(page, `col-plan-${width}`)
    await dialog.getByRole('button', { name: 'Сохранить план' }).click()
    await expect(dialog).toHaveCount(0)
    expect((sent[1].body.p_payments as Row[]).map((p) => p.amount)).toEqual([15000, 16000, 16000])
    await done()
  })

  test(`${width}px: a cost, and closing with a reason`, async ({ browser }) => {
    const { page, sent, done } = await open(browser, width, 'claims', '/claims/collection/k1')
    await page.getByRole('button', { name: 'Записать расход' }).click()
    let dialog = page.getByRole('dialog')
    await dialog.getByText('Юристы').click()
    await dialog.getByRole('textbox', { name: /^Сумма/ }).fill('300')
    await dialog.getByRole('textbox', { name: 'Платёжный документ' }).fill('PO-32')
    await dialog.getByRole('button', { name: 'Записать расход' }).click()
    await expect(dialog).toHaveCount(0)
    expect(sent[0].body).toMatchObject({ p_kind: 'lawyer', p_amount: 300, p_currency: 'USD', p_reference: 'PO-32' })

    await page.getByRole('button', { name: 'Закрыть дело' }).click()
    dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('radio', { name: /Долг погашен/ })).toBeDisabled()
    await dialog.getByText('Мировое соглашение').click()
    const send = dialog.getByRole('button', { name: 'Закрыть дело' })
    await expect(send).toBeDisabled()
    await dialog.getByRole('textbox', { name: 'Причина' }).fill('Согласились на 60%')
    await shot(page, `col-close-${width}`)
    await send.click()
    await expect(dialog).toHaveCount(0)
    expect(sent[1].body).toMatchObject({ p_outcome: 'settled', p_note: 'Согласились на 60%' })
    await done()
  })

  test(`${width}px: opened from a claim; the desk reads, others do not write`, async ({ browser }) => {
    const claims = await open(browser, width, 'claims', `/claims/${CLAIM}`)
    const card = claims.page.locator('[data-collection-card]')
    await card.getByRole('button', { name: 'Начать взыскание' }).click()
    const dialog = claims.page.getByRole('dialog')
    const send = dialog.getByRole('button', { name: 'Начать взыскание' })
    await dialog.getByText('Внешняя фирма').click()
    await expect(send).toBeDisabled()
    await dialog.getByText('Мы сами').click()
    await shot(claims.page, `col-open-${width}`)
    await send.click()
    await expect(claims.page).toHaveURL(/\/claims\/collection\/k1$/)
    expect(claims.sent[0].body).toMatchObject({ p_claim_id: CLAIM, p_notification_id: null, p_conducted_by: 'insurer' })
    await claims.done()

    const reader = await open(browser, width, 'credit', '/claims/collection/k1')
    await expect(reader.page.getByText('Истекает срок давности', { exact: true })).toBeVisible()
    await expect(reader.page.getByRole('button', { name: 'Записать шаг' })).toHaveCount(0)
    await reader.done()
  })

  test(`${width}px: the policyholder sees the shared steps`, async ({ browser }) => {
    const mine = {
      id: 'k1', case_number: 'COL-2026-0001', claim_id: null, overdue_notification_id: 'n1', debtor_name: 'Almaty Trade Center', currency_code: 'USD',
      stage: 'legal', conducted_by: 'insurer', agent_name: null, closed_at: null, outcome: null, debt: 64000, collected: 16000, remaining: 48000,
      plan: PLAN.map(({ due_on, amount }) => ({ due_on, amount })),
      steps: [{ id: 's5', kind: 'lawsuit', happened_on: day(-2), note: 'Иск подан в экономический суд.', amount: null, detail: { reference: '4-1001/26' } }],
    }
    const { page, done } = await open(browser, width, 'client', '/portal/overdues', { client_collections: [mine] })
    const card = page.locator('[data-my-collection]')
    await expect(card.getByText('Иск подан в экономический суд.')).toBeVisible()
    await expect(card.getByText('Кто взыскивает: Страховщик')).toBeVisible()
    await card.scrollIntoViewIfNeeded()
    await fits(page)
    await shot(page, `col-portal-${width}`)
    await done()
  })
}
