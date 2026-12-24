/**
 * The deadline of a credit limit request (0105): the queue sorts by it and
 * says what is late, the request page names it, the policyholder sees when to
 * expect the answer, admin keeps the term and the calendar.
 */

import { expect, test } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'

import { sealNetwork } from '../support/network'
import { stubBackend } from '../support/stub'
import type { StubReply, StubRequest } from '../support/stub'
import { loadFixture, replay } from '../layout/fixtures'

type Row = Record<string, unknown>
/** The Tashkent day, as the app counts it. */
const day = (offset: number) => new Date(Date.now() + 5 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10)
const rowsOf = (reply: StubReply | undefined): Row[] =>
  Array.isArray(reply?.json) ? (reply.json as Row[]) : reply?.json ? [reply.json as Row] : []

async function open(
  browser: Browser,
  role: 'credit' | 'client' | null, // null: admin, who has no recording
  extra: (request: StubRequest, recorded: (r: StubRequest) => StubReply | undefined) => StubReply | undefined,
  viewport = { width: 1440, height: 900 },
): Promise<{ page: Page; done: () => Promise<void> } | null> {
  const fixture = role ? loadFixture(role) : null
  if (role && !fixture) return null
  const context = await browser.newContext({ viewport })
  const seal = await sealNetwork(context)
  const recorded = fixture ? replay(fixture) : () => undefined
  await stubBackend(context, { lang: 'ru', ...(fixture ? { user: fixture.user } : { roles: ['admin'] }), respond: (r) => extra(r, recorded) ?? recorded(r) })
  const page = await context.newPage()
  return {
    page,
    done: async () => {
      expect(seal.violations()).toEqual([])
      await context.close()
    },
  }
}
const shot = (page: Page, name: string) =>
  process.env.SHOT_DIR ? page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` }) : Promise.resolve()

test('the queue puts the closest deadline first and names the late one', async ({ browser }) => {
  let late: Row | undefined
  const s = await open(browser, 'credit', (r, recorded) => {
    if (r.resource !== 'credit_limit_requests' || r.method !== 'GET') return undefined
    if (late && r.url.searchParams.get('id') === `eq.${String(late.id)}`) return { json: r.single ? late : [late] }
    const reply = recorded(r)
    const rows = rowsOf(reply)
    if (!rows.length) return reply
    const dated = rows.map((row, i) => ({ ...row, status: 'submitted', decided_at: null, withdrawn_at: null, decision_due_on: i === 0 ? day(-2) : day(i) }))
    late ??= dated[0]
    return { ...reply, json: [...dated].reverse() }
  })
  test.skip(!s, 'no recorded credit fixture')
  if (!s) return
  await s.page.goto('/limits?view=queue&tab=review')
  const body = s.page.locator('tbody tr')
  await expect(s.page.getByRole('columnheader', { name: 'Решить до' })).toBeVisible()
  await expect(body.first()).toContainText('опоздание 2 дня')
  await shot(s.page, 'queue')
  await s.page.goto(`/limits/${String(late?.id)}`)
  await expect(s.page.getByText('опоздание 2 дня')).toBeVisible()
  await shot(s.page, 'request')
  await s.done()
})

for (const width of [1440, 390]) {
  test(`the policyholder sees when to expect the answer at ${width} px`, async ({ browser }) => {
    const base = (id: number, over: Row): Row => ({
      id: `00000000-0000-4000-8000-00000000d00${id}`, kind: 'request', policy_id: 'p', policy_number: 'TCI-2026-0001',
      buyer_id: 'b', buyer_name: `Байер ${id}`, proposed_name: null, requested_amount: 100000, currency_code: 'USD',
      requested_payment_terms_days: 60, justification: null, status: 'submitted', created_at: new Date().toISOString(),
      decided_at: null, may_amend: true, may_withdraw: true, amended_at: null, replaces_request_id: null, answer_by: null, ...over,
    })
    const s = await open(browser, 'client', (r) =>
      r.resource === 'v_client_limit_requests'
        ? { json: [
            base(1, { answer_by: day(3) }),
            base(2, { status: 'information_gathering' }),
            base(3, { status: 'under_review', answer_by: day(-1), may_amend: false }),
            base(4, { status: 'decided', answer_by: day(1), may_amend: false, may_withdraw: false }),
          ] }
        : undefined, { width, height: 900 })
    test.skip(!s, 'no recorded client fixture')
    if (!s) return
    await s.page.goto('/portal/limits')
    await expect(s.page.getByText('Срок ответа появится, когда соберём данные о байере')).toBeVisible()
    await expect(s.page.getByText('Срок ответа прошёл, решение ещё готовится')).toBeVisible()
    await expect(s.page.getByText('Готовим ответ')).toBeVisible()
    await expect(s.page.getByText(/^Ответ до /)).toHaveCount(2)
    expect(await s.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await shot(s.page, `portal-limits-${width}`)
    await s.page.goto('/portal')
    await expect(s.page.getByText(/^Ответ до /).first()).toBeVisible()
    await shot(s.page, `portal-home-${width}`)
    await s.done()
  })
}

test('admin changes the term and adds a day off', async ({ browser }) => {
  const calls: { fn: string; body: unknown }[] = []
  const s = await open(browser, null, (r) => {
    if (r.resource === 'workflow_settings') return { json: r.single ? { limit_decision_days: 3 } : [{ limit_decision_days: 3 }] }
    if (r.resource === 'calendar_exceptions') return { json: [{ day: day(20), working: false, note: 'Рамазан хайит' }] }
    if (r.resource === 'set_limit_decision_days' || r.resource === 'set_calendar_exception') {
      calls.push({ fn: r.resource, body: r.body })
      return { json: null }
    }
    return undefined
  })
  if (!s) return
  await s.page.goto('/admin?tab=authorities')
  await expect(s.page.getByText('Рамазан хайит', { exact: true })).toBeVisible()
  const term = s.page.getByRole('textbox', { name: 'Рабочих дней на решение' })
  const card = s.page.locator('section, div').filter({ has: term }).filter({ has: s.page.getByRole('button', { name: 'Сохранить' }) }).last()
  await term.fill('45')
  await expect(s.page.getByText('Укажите от 1 до 30 рабочих дней')).toBeVisible()
  await term.fill('5')
  await shot(s.page, 'admin')
  await card.getByRole('button', { name: 'Сохранить' }).click()
  await expect.poll(() => calls.length).toBe(1)
  expect(JSON.stringify(calls[0])).toContain('5')
  await s.done()
})
