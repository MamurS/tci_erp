/**
 * Access that ends (0146): an open window signs itself out and says why, and
 * admin hands on the tasks a disabled person left. The network is SEALED.
 */

import { expect, test } from '@playwright/test'
import type { Browser } from '@playwright/test'

import { sealNetwork } from '../support/network'
import { stubBackend } from '../support/stub'
import type { StubOptions } from '../support/stub'

test.use({ launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined } })

type Row = Record<string, unknown>
const LEAVER = '21111111-2222-4333-8444-555555555555'
const COLLEAGUE = '31111111-2222-4333-8444-555555555555'
const STATUS = { aal: 'aal2', access_ended: false, rotation_pending: false, mfa_enrolled: true, mfa_required: false, mfa_satisfied: true, mfa_staff_enforced_from: null, locked_until: null }
const task = (n: number, over: Row = {}): Row => ({
  id: `41111111-2222-4333-8444-55555555555${n}`, task_type: 'limit_needs_decision', object_type: 'credit_limit_request',
  object_id: `51111111-2222-4333-8444-55555555555${n}`, title_key: 'agenda.tasks.limit_needs_decision', params: {},
  target_role: 'credit_underwriter', target_user: LEAVER, due_at: null, priority: 'normal', status: 'open', completed_by: null,
  completed_at: null, source_event_id: null, created_at: '2026-12-20T00:00:00Z', snoozed_until: null, snoozed_by: null, ...over,
})
const user = (user_id: string, full_name: string, disabled = false): Row => ({
  user_id, email: `${user_id.slice(0, 2)}@example.com`, full_name, roles: ['credit_underwriter'], disabled,
  must_change_password: false, last_sign_in_at: null, created_at: '2026-01-01T00:00:00Z',
})

async function open(browser: Browser, size: { width: number; height: number }, role: string, path: string, respond: StubOptions['respond']) {
  const context = await browser.newContext({ viewport: size })
  await sealNetwork(context)
  await stubBackend(context, { lang: 'ru', roles: [role], respond })
  const page = await context.newPage()
  await page.goto(path)
  return { context, page }
}

test('an ended session leaves the open window for the sign-in page, which says why', async ({ browser }) => {
  let ended = false
  const { context, page } = await open(browser, { width: 1440, height: 900 }, 'sales', '/entities', (r) =>
    r.resource === 'my_auth_status' ? { json: { ...STATUS, access_ended: ended } } : undefined)
  await expect(page.getByRole('navigation').first()).toBeVisible()
  // Coming back to the window while access stands changes nothing.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(page).toHaveURL(/entities/)
  ended = true
  await page.evaluate(() => window.dispatchEvent(new Event('tci:refused')))
  await expect(page.getByText(/Ваш сеанс завершён администратором/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Войти' })).toBeVisible()
  await context.close()
})

for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }])
  test(`admin hands on what a disabled person left, at ${size.width}`, async ({ browser }) => {
    const sent: Row[] = []
    const { context, page } = await open(browser, size, 'admin', '/admin', (r) => {
      if (r.resource === 'my_auth_status') return { json: STATUS }
      if (r.resource === 'v_admin_users') return { json: [user(LEAVER, 'Анна Каримова', true), user(COLLEAGUE, 'Бахтиёр Очень-Длиннофамильный-Абдурахманов')] }
      if (r.resource === 'tasks_left_by')
        return { json: { own: 0, staying: 2, tasks: sent.length ? [] : [task(1), task(2), task(3, { task_type: 'entity_request_resolved', object_type: 'entity_request', title_key: 'agenda.tasks.entity_request_resolved_created', params: { name: 'Zarafshon Textile' }, target_role: null })], people: [{ user_id: COLLEAGUE, full_name: 'Бахтиёр Очень-Длиннофамильный-Абдурахманов', email: 'b@example.com', roles: ['credit_underwriter'] }] } }
      if (r.resource === 'hand_over_tasks') { const b = JSON.parse(r.body ?? '{}') as Row; sent.push(b); return { json: (b.p_tasks as string[]).length } }
      return undefined
    })
    await page.getByRole('row', { name: /Анна Каримова/ }).getByRole('button', { name: /Действия/ }).click()
    await page.getByRole('menuitem', { name: 'Передать задачи' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByText('Ещё 2 шага валидации не передаются')).toBeVisible()
    const submit = dialog.getByRole('button', { name: /^Передать/ })
    await expect(submit).toBeDisabled()
    for (const group of ['credit_underwriter', 'personal'])
      await dialog.locator(`[data-hand-over="${group}"]`).getByRole('combobox').selectOption(COLLEAGUE)
    await dialog.getByRole('textbox').fill('Ушла из компании')
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/handover-${size.width}.png` })
    await submit.click()
    await expect.poll(() => sent.length).toBe(2)
    expect(sent[0]).toMatchObject({ p_from: LEAVER, p_to: COLLEAGUE, p_note: 'Ушла из компании' })
    expect((sent[0].p_tasks as string[]).length).toBe(2)
    await expect(dialog).toHaveCount(0)
    await context.close()
  })
