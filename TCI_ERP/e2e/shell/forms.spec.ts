/**
 * Forms 2.0: the rating studio, the limit decision and the one-time
 * credentials card, worked by a person — and nothing in them crosses the
 * edge of its box (owner, 2026-12-24: a generated password ran over the
 * card's border), at 1440 px and on a phone.
 *
 * SHOT_DIR=… keeps screenshots. The network is SEALED.
 */

import { expect, test } from '@playwright/test'
import type { Browser, Locator, Page } from '@playwright/test'

import { loadFixture, replay } from '../layout/fixtures'
import { sealNetwork } from '../support/network'
import { stubBackend } from '../support/stub'
import type { StubReply, StubRequest } from '../support/stub'

test.use({ launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined } })

type Row = Record<string, unknown>
const WIDTHS = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const

const shot = async (page: Page, name: string, fullPage = false) => {
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, fullPage })
}

/** Every element with text of its own whose text is wider than the box it
 * must stay in: past the edge of `root`, or of a clipping box inside it. */
async function overflowing(root: Locator): Promise<string[]> {
  return root.evaluate((box) => {
    const edge = box.getBoundingClientRect()
    const bad: string[] = []
    for (const el of box.querySelectorAll<HTMLElement>('*')) {
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? '').trim())
      if (!own || el.closest('.sr-only, .truncate, select, svg')) continue
      const range = document.createRange()
      range.selectNodeContents(el)
      const r = range.getBoundingClientRect()
      if (r.width === 0) continue
      if (r.right > edge.right + 1 || r.left < edge.left - 1) bad.push(`${el.tagName}: ${(el.textContent ?? '').slice(0, 60)}`)
    }
    return bad
  })
}

async function open(browser: Browser, size: (typeof WIDTHS)[number], respond: (r: StubRequest, recorded: () => StubReply | undefined) => StubReply | undefined, roles?: string[]) {
  const fixture = loadFixture('credit')!
  const recorded = replay(fixture)
  const context = await browser.newContext({ viewport: size })
  await sealNetwork(context)
  await stubBackend(context, {
    lang: 'ru',
    user: fixture.user,
    ...(roles ? { roles } : {}),
    respond: (r) => respond(r, () => recorded(r)),
  })
  return { context, page: await context.newPage(), fixture }
}

/** As long as a generated one, and plainly invented (the secret scan reads this file). */
const SHOWN = Array.from({ length: 9 }, () => 'Wide').join('-')

const COLLEAGUES = [{ user_id: '00000000-0000-4000-8000-0000000000c1', name: 'Gulnora Ergasheva' }]

/** Owner, 2026-12-29: the wheel moved the page under the form, the demo bar
 * with it, and the form — sized from the bar's lower edge — changed height. */
test('rating studio: turning the wheel changes neither its size nor the page', async ({ browser }) => {
  const fixture = loadFixture('credit')!
  const context = await browser.newContext({ viewport: { width: 1660, height: 900 } })
  await sealNetwork(context)
  const recorded = replay(fixture)
  await stubBackend(context, {
    lang: 'ru',
    user: fixture.user,
    demoMode: true,
    roles: ['credit_analyst'],
    respond: (r) => {
      if (r.resource === 'user_roles') return { json: [{ role: 'credit_analyst' }] }
      if (r.resource === 'acting_role') return { json: 'credit_analyst' }
      if (r.resource === 'held_roles') return { json: ['credit_analyst'] }
      if (r.resource === 'buyer_adt_state') return { json: { enabled: false, live: null, block: null, history: [] } }
      if (r.resource === 'entity_beneficial_owners') return { json: [] }
      if (r.resource === 'rating_proposal_state') return { json: { pending: null, history: [], can_propose: true } }
      if (r.resource === 'rating_scorecard_of') return { json: null }
      if (r.resource === 'rating_proposals' && r.method === 'GET') return { json: [] }
      if (r.resource === 'rating_send_options')
        return { json: { can_self: true, colleagues: COLLEAGUES, level: { rank: 1, is_committee: false, members: COLLEAGUES } } }
      if (r.resource === 'rating_scorecard_settings')
        return { json: { weights: { general: 25, balance_sheet: 30, profit_loss: 25, payment: 20 } } }
      return recorded(r)
    },
  })
  // The whole window: beside the page the form lets the page scroll.
  await context.addInitScript(() => localStorage.setItem('tci-erp-dock:full', '1'))
  const page = await context.newPage()
  await page.goto('/entities/1fdc50be-d2aa-b05a-3083-92fa34f1ae73')
  await expect(page.getByTestId('demo-banner')).toBeVisible()
  // The button in the card's header: the page is at its top, the bar in view.
  await page.getByRole('button', { name: 'Задать рейтинг', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('[data-pillar]')).toHaveCount(4)
  await page.waitForTimeout(250)
  const scrollable = () => page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)
  expect(await scrollable(), 'the page is long enough to scroll').toBeGreaterThan(100)
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  const before = await dialog.boundingBox()
  await page.mouse.move(800, 300)
  await page.mouse.wheel(0, 500)
  await page.waitForTimeout(200)
  expect(await dialog.boundingBox()).toEqual(before)
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  // Closed, the page scrolls again.
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await page.mouse.wheel(0, 500)
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100)
  await context.close()
})

for (const size of WIDTHS) {
  test(`rating studio: a grade from four presses @${size.width}`, async ({ browser }) => {
    const sent: Row[] = []
    const { context, page } = await open(browser, size, (r, recorded) => {
      if (r.resource === 'rating_proposal_state') return { json: { pending: null, history: [], can_propose: true } }
      if (r.resource === 'rating_scorecard_of') return { json: null }
      if (r.resource === 'rating_proposals' && r.method === 'GET') return { json: [] }
      if (r.resource === 'rating_send_options')
        return { json: { can_self: true, colleagues: COLLEAGUES, level: { rank: 1, is_committee: false, members: COLLEAGUES } } }
      if (r.resource === 'rating_scorecard_settings')
        return { json: { weights: { general: 25, balance_sheet: 30, profit_loss: 25, payment: 20 } } }
      if (r.resource === 'submit_rating_scorecard') {
        sent.push(JSON.parse(r.body ?? '{}') as Row)
        return { json: { pending: null, history: [], can_propose: true } }
      }
      return recorded()
    })
    await page.goto('/entities/1fdc50be-d2aa-b05a-3083-92fa34f1ae73?tab=rating')
    await page.getByRole('button', { name: 'Задать рейтинг вручную' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.locator('[data-pillar]')).toHaveCount(4)
    const submit = dialog.getByRole('button', { name: 'Отправить на валидацию' })
    // It opens filled in and could be sent as it stands; here, by hand.
    await expect(submit).toBeEnabled()
    if (size.width >= 1440) await dialog.getByRole('button', { name: 'Развернуть на весь экран' }).click()
    await dialog.getByRole('button', { name: 'Очистить' }).click()
    await expect(submit).toBeDisabled()
    await shot(page, `studio-empty-${size.width}`)

    // The input is the 1 px native radio: a person presses the drawn cell.
    const press = (pillar: string, grade: string) =>
      dialog.locator(`[data-pillar="${pillar}"] [data-grade-rail] label`).filter({ has: page.locator(`input[value="${grade}"]`) }).click()
    await press('general', 'B1')
    await dialog.locator('[data-pillar="general"] select').selectOption({ label: 'Опытный менеджмент' })
    await press('payment', 'C1')
    await dialog.locator('[data-pillar="payment"] select').selectOption({ label: 'Задержки платежей' })
    // 25 : 20 spread to 56 : 44 → 4.88 → B2.
    await expect(dialog.getByTestId('final-grade')).toHaveText('B24.9')
    await expect(dialog.getByTestId('average-line')).toHaveText('2.24 + 2.64 = 4.88 → B2 · 4.9')
    await expect(submit).toBeDisabled()
    await dialog.getByLabel('Обоснование').fill('Стабильный бизнес, но платит с задержкой.')
    await expect(submit).toBeEnabled()
    await shot(page, `studio-filled-${size.width}`)
    expect(await overflowing(dialog)).toEqual([])
    // Everything in view at once (owner, 2026-12-28): neither side scrolls,
    // filled in, with the final grade adjusted.
    if (size.width >= 1440) {
      await dialog.locator('aside [data-grade-rail] label').nth(5).click()
      for (const view of [{ width: 1440, height: 900 }, { width: 1620, height: 1000 }, { width: 1920, height: 950 }]) {
        await page.setViewportSize(view)
        const hidden = await dialog.getByTestId('rating-scorecard').evaluate((box) =>
          [...box.children].filter((c) => c.clientHeight > 0).map((c) => c.scrollHeight - c.clientHeight),
        )
        expect(hidden, `${view.width}×${view.height}`).toEqual([0, 0])
        await shot(page, `studio-full-${view.width}`)
      }
      await page.setViewportSize(size)
      await dialog.locator('aside [data-grade-rail] label').nth(4).click()
    }

    // What was typed is not thrown away by a stray Escape.
    await page.keyboard.press('Escape')
    await expect(page.getByText('Закрыть без сохранения?')).toBeVisible()
    await page.getByRole('button', { name: 'Продолжить заполнение' }).click()
    await submit.click()
    await expect(dialog).toHaveCount(0)
    expect(sent).toHaveLength(1)
    await context.close()
  })

  test(`limit decision: press, amount, term @${size.width}`, async ({ browser }) => {
    let limit: Row | undefined
    const { context, page } = await open(browser, size, (r, recorded) => {
      if (r.resource === 'credit_limit_requests' && r.method === 'GET') {
        if (limit && r.url.searchParams.get('id') === `eq.${String(limit.id)}`) return { json: r.single ? limit : [limit] }
        const reply = recorded()
        const rows = (Array.isArray(reply?.json) ? reply.json : []) as Row[]
        if (rows.length) limit ??= { ...rows[0], status: 'under_review', decided_at: null, withdrawn_at: null }
        return reply
      }
      if (r.resource === 'my_authority_uzs') return { json: 5_000_000_000_000 }
      if (r.resource === 'entity_beneficial_owners' || r.resource === 'buyer_debts') return { json: [] }
      return recorded()
    })
    await page.goto('/limits?view=queue')
    await expect.poll(() => limit?.id).toBeTruthy()
    await page.goto(`/limits/${String(limit?.id)}`)
    await page.getByRole('button', { name: 'Зафиксировать решение' }).click()
    const form = page.getByRole('dialog')
    await expect(form.locator('[data-draft-bar]')).toBeVisible()
    await shot(page, `decision-draft-${size.width}`)
    await form.getByRole('button', { name: 'Очистить' }).click()
    await expect(form.getByText('Сначала выберите решение.')).toBeVisible()
    await form.locator('label', { hasText: 'Одобрен частично' }).click()
    await form.locator('label', { hasText: '50%' }).click()
    const half = Math.round(Number(limit?.requested_amount) / 2).toLocaleString('en-US')
    await expect(form.getByRole('textbox', { name: 'Одобренная сумма' })).toHaveValue(half)
    await form.locator('label', { hasText: '6 месяцев' }).click()
    await form.getByRole('button', { name: 'Банковская гарантия или залог' }).click()
    await expect(form.getByLabel('Описание условия…')).toHaveValue('Банковская гарантия или залог')
    await expect(form.getByText(/^Действует до|^до /).last()).toBeVisible()
    await shot(page, `decision-${size.width}`, true)
    expect(await overflowing(form)).toEqual([])
    await context.close()
  })

  test(`new user: the password stays inside its card @${size.width}`, async ({ browser }) => {
    const email = 'ekaterina.konstantinopolskaya-very-long-name@subdomain.insurance-company.example'
    const { context, page } = await open(browser, size, () => undefined, ['admin'])
    await context.route('**/users**', async (route) => {
      const url = route.request().url()
      if (/\.(ts|tsx|js)(\?|$)/.test(url) || route.request().resourceType() === 'document') return route.fallback()
      const json = url.includes('provisioning-status')
        ? { configured: true }
        : { user_id: 'u1', email, full_name: null, roles: ['sales'], temporary_password: SHOWN }
      return route.fulfill({ json, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } })
    })
    await page.goto('/admin')
    await page.getByRole('button', { name: 'Создать пользователя' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('E-mail').fill(email)
    await dialog.getByRole('button', { name: /^Продажи/ }).click()
    await shot(page, `create-user-${size.width}`)
    expect(await overflowing(dialog)).toEqual([])
    await dialog.getByRole('button', { name: 'Создать', exact: true }).click()
    await expect(page.getByTestId('credentials')).toBeVisible()
    await shot(page, `credentials-${size.width}`)
    expect(await overflowing(page.getByTestId('credentials'))).toEqual([])
    await context.close()
  })
}
