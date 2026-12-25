/**
 * Endorsements and renewal (0102, 0103): an active policy is changed through
 * an endorsement, never by the edit form; the policyholder answers in the
 * portal; the document prints; a policy near its end offers its renewal.
 */

import { expect, test } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'

import { sealNetwork } from '../support/network'
import { stubBackend } from '../support/stub'
import type { StubReply, StubRequest } from '../support/stub'
import { loadFixture, replay } from '../layout/fixtures'

type Row = Record<string, unknown>
const DAY = 86_400_000
const day = (offset: number) => new Date(Date.now() + offset * DAY).toISOString().slice(0, 10)

const endorsement = (policyId: string, over: Row = {}): Row => ({
  id: '00000000-0000-4000-8000-00000000e001',
  policy_id: policyId,
  policy_number: 'TCI-2026-0001',
  currency_code: 'USD',
  endorsement_number: 1,
  status: 'proposed',
  changes: { insured_percentage: { from: 90, to: 85 }, discretionary_limit: { from: 50000, to: 30000 } },
  reason: 'Рост просрочек',
  effective_date: day(3),
  proposed_by: '00000000-0000-4000-8000-000000000099',
  proposed_at: new Date().toISOString(),
  answered_at: null,
  answered_by: null,
  answered_via: null,
  answer_note: null,
  consent_date: null,
  in_force_from: null,
  ...over,
})

async function open(
  browser: Browser,
  role: 'commercial' | 'client',
  viewport: { width: number; height: number },
  extra: (request: StubRequest, recorded: (r: StubRequest) => StubReply | undefined) => StubReply | undefined,
): Promise<{ page: Page; policy: string; done: () => Promise<void> } | null> {
  const fixture = loadFixture(role)
  if (!fixture) return null
  const context = await browser.newContext({ viewport })
  const seal = await sealNetwork(context)
  const recorded = replay(fixture)
  await stubBackend(context, { lang: 'ru', user: fixture.user, respond: (r) => extra(r, recorded) ?? recorded(r) })
  const page = await context.newPage()
  // A policy the recording holds, for the screens that open one.
  const recordedPolicies = Object.entries(fixture.responses).find(([key, r]) => key.startsWith('GET policies?') && Array.isArray(r.json))
  return {
    page,
    policy: String((recordedPolicies?.[1].json as Row[] | undefined)?.[0]?.id ?? ''),
    done: async () => {
      expect(seal.violations()).toEqual([])
      await context.close()
    },
  }
}

const rowsOf = (reply: StubReply | undefined): Row[] => {
  const json = reply?.json
  return Array.isArray(json) ? (json as Row[]) : json ? [json as Row] : []
}
/** Pictures for a person to look at, only when asked for. */
const shot = (page: Page, name: string) =>
  process.env.ENDORSEMENT_SHOTS ? page.screenshot({ path: `${process.env.ENDORSEMENT_SHOTS}/${name}.png` }) : undefined
const noOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)

/** The recorded policies, the first of them active and `days` from its end. */
function policies(request: StubRequest, recorded: (r: StubRequest) => StubReply | undefined, days: number): StubReply | undefined {
  if (request.rpc || request.resource !== 'policies' || request.method !== 'GET') return undefined
  const rows = rowsOf(recorded(request)).map((p): Row => ({ renewed_from_id: null, renewal_declined_at: null, noa_window_days: 30, ...p }))
  if (rows.length === 0) return undefined
  const asked = request.url.searchParams.get('id')?.replace('eq.', '')
  const active = { status: 'active', inception_date: day(days - 364), expiry_date: day(days) }
  const list = rows.map((p, i) => (asked ? p.id === asked || rows.length === 1 : i === 0) ? { ...p, ...(asked ? { id: asked } : {}), ...active } : p)
  return { json: request.single ? (list.find((p) => p.id === asked) ?? list[0]) : list }
}

test('an active policy changes through an endorsement, not the edit form', async ({ browser }) => {
  const calls: Row[] = []
  let list: Row[] = []
  const session = await open(browser, 'commercial', { width: 1440, height: 900 }, (request, recorded) => {
    if (request.rpc && request.resource === 'propose_policy_endorsement') {
      const body = JSON.parse(request.body ?? '{}') as Row
      calls.push(body)
      list = [endorsement(String(body.p_policy_id))]
      return { json: '00000000-0000-4000-8000-00000000e001' }
    }
    if (request.resource === 'policy_endorsements') return { json: list }
    return policies(request, recorded, 200)
  })
  test.skip(!session, 'no commercial fixture')
  if (!session) return
  const { page, policy, done } = session
  await page.goto(`/policies/${policy}/edit`)
  await expect(page).toHaveURL(/tab=endorsements/)
  await expect(page.getByText('Аддендумов нет')).toBeVisible()

  await page.getByRole('button', { name: 'Изменить условия' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('Ни одно условие пока не изменено')).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Отправить страхователю' })).toBeDisabled()
  // Only the terms pressed are shown to be changed.
  await dialog.getByRole('button', { name: 'Процент покрытия' }).click()
  const pct = dialog.getByRole('textbox', { name: 'Процент покрытия' })
  await pct.fill('45')
  await expect(dialog.getByText('Процент покрытия должен быть от 50 до 100%')).toBeVisible()
  await pct.fill('82')
  await expect(dialog.locator('[data-endorsement-changes]')).toContainText('82%')
  await shot(page, 'form')
  await dialog.getByLabel('Основание').fill('Рост просрочек')
  await dialog.getByRole('button', { name: 'Отправить страхователю' }).click()
  await expect(dialog).toBeHidden()
  expect(calls).toHaveLength(1)
  expect(calls[0]!.p_changes).toEqual({ insured_percentage: 82 })
  await expect(page.locator('[data-endorsement="proposed"]')).toContainText('Ждёт ответа страхователя')
  await shot(page, 'tab')
  // Another colleague records an answer that came on paper.
  await expect(page.getByRole('button', { name: 'Внести ответ страхователя' })).toBeEnabled()

  await page.getByRole('link', { name: 'Печатная форма' }).click()
  await expect(page.locator('article h1')).toContainText('Аддендум № 1 к полису')
  await expect(page.locator('article')).toContainText('85%')
  await shot(page, 'print')
  await done()
})

test('a policy near its end offers its renewal with the figures of the period', async ({ browser }) => {
  const calls: Row[] = []
  const session = await open(browser, 'commercial', { width: 1440, height: 900 }, (request, recorded) => {
    if (request.rpc && request.resource === 'renew_policy') {
      calls.push(JSON.parse(request.body ?? '{}') as Row)
      return { status: 400, json: { code: 'P0001', message: 'renewal_number_taken: another policy has this number' } }
    }
    return policies(request, recorded, 20)
  })
  test.skip(!session, 'no commercial fixture')
  if (!session) return
  const { page, policy, done } = session
  await page.goto(`/policies/${policy}`)
  const panel = page.locator('[data-renewal]')
  await expect(panel).toContainText('Полис заканчивается через 20 дней')
  await expect(panel).toContainText('Коэффициент убыточности')
  await shot(page, 'renewal')
  await panel.getByRole('button', { name: 'Продлить полис' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Номер полиса')).toHaveValue(/-R1$/)
  await dialog.getByRole('button', { name: 'Подготовить продление' }).click()
  await expect(dialog.getByRole('alert')).toContainText('Полис с таким номером уже есть.')
  expect(calls[0]).toMatchObject({ p_inception_date: day(21) })
  await done()
})

for (const [name, viewport] of [
  ['desktop', { width: 1440, height: 900 }],
  ['phone', { width: 390, height: 844 }],
] as const) {
  test(`the policyholder answers an endorsement in the portal (${name})`, async ({ browser }) => {
    const calls: Row[] = []
    let policyId = ''
    const session = await open(browser, 'client', viewport, (request, recorded) => {
      if (request.resource === 'v_client_policies') {
        const reply = recorded(request)
        policyId = String(rowsOf(reply)[0]?.id ?? '')
        return reply
      }
      if (request.rpc && request.resource === 'client_answer_endorsement') {
        calls.push(JSON.parse(request.body ?? '{}') as Row)
        return { json: null }
      }
      if (request.resource === 'v_client_endorsements')
        return {
          json: [
            endorsement(policyId, calls.length ? { status: 'agreed', answered_at: new Date().toISOString(), in_force_from: day(3) } : {}),
          ],
        }
      return undefined
    })
    test.skip(!session, 'no client fixture')
    if (!session) return
    const { page, done } = session
    await page.goto('/portal/policies')
    await page.waitForLoadState('networkidle')
    await page.reload()
    const card = page.locator('[data-endorsement]').first()
    await expect(card).toContainText('Ждёт вашего ответа')
    await expect(card).toContainText('85%')
    await card.scrollIntoViewIfNeeded()
    await shot(page, `portal-${name}`)
    expect(await noOverflow(page)).toBe(true)
    await card.getByRole('button', { name: 'Отклонить' }).click()
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Отклонить' })).toBeDisabled()
    await page.keyboard.press('Escape')
    await card.getByRole('button', { name: 'Согласиться' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Согласиться' }).click()
    await expect(card).toContainText('Согласован')
    expect(calls).toEqual([{ p_id: '00000000-0000-4000-8000-00000000e001', p_accept: true, p_comment: null }])
    await done()
  })
}
