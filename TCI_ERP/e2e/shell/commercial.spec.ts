/**
 * The commercial underwriter's tools: a submission worked on one screen, its
 * terms and a policy's in the shared form with their meaning in money, an
 * endorsement, a renewal and the issue of the policy — at 1440 px and on a
 * phone, with no text past the edge of its box.
 *
 * SHOT_DIR=… keeps screenshots. The network is SEALED.
 */

import { expect, test } from '@playwright/test'
import type { Browser, Locator, Page } from '@playwright/test'

import { loadFixture, replay } from '../layout/fixtures'
import { sealNetwork } from '../support/network'
import { stubBackend } from '../support/stub'

test.use({ launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined } })

type Row = Record<string, unknown>
const POLICY = 'fc674ddf-0d51-5e62-75e4-e372915e15a5'
const REQUEST = '38eb2ba9-a436-4c73-334b-bc5e6be7d416'
const WIDTHS = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10)

const shot = async (page: Page, name: string, fullPage = false) => {
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, fullPage })
}

async function overflowing(root: Locator): Promise<string[]> {
  return root.evaluate((box) => {
    const edge = box.getBoundingClientRect()
    const bad: string[] = []
    for (const el of box.querySelectorAll<HTMLElement>('*')) {
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? '').trim())
      if (!own || el.closest('.sr-only, .truncate, .overflow-x-auto, select, svg')) continue
      const range = document.createRange()
      range.selectNodeContents(el)
      const r = range.getBoundingClientRect()
      if (r.width > 0 && (r.right > edge.right + 1 || r.left < edge.left - 1))
        bad.push(`${el.tagName}: ${(el.textContent ?? '').slice(0, 60)}`)
    }
    return bad
  })
}

/** The recording, worked as commercial underwriting; `rows` patches what the
 * tables return, and every write is kept instead of sent. */
async function open(browser: Browser, size: (typeof WIDTHS)[number], recording: 'sales' | 'commercial', rows: Record<string, Row>) {
  const fixture = loadFixture(recording)!
  const recorded = replay(fixture)
  const sent: { to: string; body: Row }[] = []
  const context = await browser.newContext({ viewport: size })
  const seal = await sealNetwork(context)
  await stubBackend(context, {
    lang: 'ru',
    user: fixture.user,
    respond: (r) => {
      if (r.resource === 'user_roles') return { json: [{ role: 'commercial_underwriter' }] }
      if (r.resource === 'acting_role') return { json: 'commercial_underwriter' }
      if (/^(current_user_roles|held_roles)$/.test(r.resource)) return { json: ['commercial_underwriter'] }
      if ((!r.rpc && r.method === 'PATCH') || /^(propose_policy_endorsement|renew_policy|bind_insurance_request)$/.test(r.resource)) {
        sent.push({ to: r.resource, body: JSON.parse(r.body ?? '{}') as Row })
        return { json: r.rpc ? POLICY : r.single ? {} : [{}] }
      }
      const reply = recorded(r)
      const patch = rows[r.resource]
      if (!reply || !patch || r.method !== 'GET') return reply
      const json = reply.json
      return { ...reply, json: Array.isArray(json) ? json.map((x) => ({ ...(x as Row), ...patch })) : { ...(json as Row), ...patch } }
    },
  })
  const page = await context.newPage()
  const done = async () => {
    expect(seal.violations()).toEqual([])
    await context.close()
  }
  return { page, sent, done }
}

const fits = async (page: Page, root: Locator) => {
  expect(await overflowing(root)).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
}

for (const size of WIDTHS) {
  const at = `@${size.width}`

  test(`a submission on one screen, its terms priced as they are set ${at}`, async ({ browser }) => {
    const { page, sent, done } = await open(browser, size, 'sales', {
      insurance_requests: { status: 'commercial_review', deductible_each_loss: null, aggregate_first_loss: null },
    })
    await page.goto(`/requests/${REQUEST}`)
    const panel = page.locator('[data-request-case]')
    await expect(panel).toContainText('40,000 USD')
    await expect(panel.locator('[data-readiness]')).toContainText('2 из 2')
    await expect(panel.getByRole('button', { name: 'Завершить коммерческое рассмотрение' })).toBeEnabled()
    await shot(page, `cu-request-${size.width}`, true)
    await fits(page, page.locator('main'))

    await page.getByRole('button', { name: 'Изменить условия' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('group', { name: 'Быстрый выбор: Процент покрытия' }).getByRole('button', { name: '80%' }).click()
    await expect(dialog.locator('[data-example-payable]')).toHaveText('160,000 USD')
    await dialog.getByRole('textbox', { name: 'Ставка премии' }).fill('1')
    await expect(dialog.locator('[data-year-premium]')).toHaveText('60,000 USD')
    await shot(page, `cu-terms-${size.width}`)
    await fits(page, dialog)
    await dialog.getByRole('button', { name: 'Сохранить условия' }).click()
    await expect(dialog).toHaveCount(0)
    expect(sent[0]).toMatchObject({ to: 'insurance_requests', body: { insured_percentage: 80, premium_rate_pct: 1, deductible_each_loss: null } })

    await page.getByRole('tab', { name: 'Предложение' }).click()
    await expect(page).toHaveURL(/tab=offer/)
    await expect(panel).toBeVisible()
    await fits(page, page.locator('main'))
    await done()
  })

  test(`an accepted submission becomes a policy ${at}`, async ({ browser }) => {
    const { page, sent, done } = await open(browser, size, 'sales', { insurance_requests: { status: 'accepted' } })
    await page.goto(`/requests/${REQUEST}`)
    await page.locator('[data-request-case]').getByRole('button', { name: 'Выпустить полис' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('1,600,000 USD')
    await dialog.getByLabel('Номер полиса').fill('TCI-2026-0099')
    await shot(page, `cu-bind-${size.width}`)
    await fits(page, dialog)
    await dialog.getByRole('button', { name: 'Выпустить полис' }).click()
    await expect.poll(() => sent.map((s) => s.to)).toContain('bind_insurance_request')
    await done()
  })

  test(`a renewal's draft shows what changed since the previous policy ${at}`, async ({ browser }) => {
    const { page, sent, done } = await open(browser, size, 'commercial', {
      // The recording holds one policy: it stands for its own predecessor.
      policies: { status: 'draft', renewed_from_id: POLICY },
    })
    await page.goto(`/policies/${POLICY}/edit`)
    await expect(page.getByText(/^Продление полиса /)).toBeVisible()
    await expect(page.locator('[data-was]')).toHaveCount(0)
    await page.getByRole('group', { name: 'Быстрый выбор: Процент покрытия' }).getByRole('button', { name: '80%' }).click()
    await expect(page.locator('[data-term="insured_percentage"] [data-was]')).toContainText('90%')
    await page.getByRole('textbox', { name: 'Ставка премии' }).fill('0.36')
    await expect(page.locator('[data-premium-change]')).toContainText('На 100')
    // A multiple caps nothing in the claim calculation: said, not hidden.
    const liability = page.locator('[data-term="max_liability"]')
    await liability.getByText('× премии', { exact: true }).click()
    await liability.getByRole('group', { name: /Быстрый выбор/ }).getByRole('button').first().click()
    await expect(page.locator('[data-terms-reading]')).toContainText('не ограничивает выплату автоматически')
    await shot(page, `cu-form-${size.width}`, true)
    await fits(page, page.locator('main'))
    await page.getByRole('button', { name: 'Сохранить', exact: true }).click()
    await expect.poll(() => sent.length).toBe(1)
    expect(sent[0]!.body).toMatchObject({ insured_percentage: 80, max_liability_amount: null })
    await done()
  })

  test(`an endorsement and a renewal of a policy in force ${at}`, async ({ browser }) => {
    const { page, sent, done } = await open(browser, size, 'commercial', {
      policies: { status: 'active', renewed_from_id: null, renewal_declined_at: null, noa_window_days: 30, inception_date: day(-344), expiry_date: day(20) },
    })
    await page.goto(`/policies/${POLICY}`)
    await expect(page.locator('[data-policy-now]')).toContainText('осталось 20 дней')
    await shot(page, `cu-policy-${size.width}`, true)
    await fits(page, page.locator('main'))

    await page.locator('[data-renewal]').getByRole('button', { name: 'Продлить полис' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('Что будет дальше')
    await shot(page, `cu-renew-${size.width}`)
    await fits(page, dialog)
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)

    await page.goto(`/policies/${POLICY}?tab=endorsements`)
    await page.getByRole('button', { name: 'Изменить условия' }).first().click()
    await dialog.getByRole('button', { name: 'Дискреционный лимит' }).click()
    await dialog.getByRole('button', { name: 'Процент покрытия' }).click()
    await dialog.getByRole('textbox', { name: 'Дискреционный лимит' }).fill('30000')
    await dialog.getByRole('textbox', { name: 'Процент покрытия' }).fill('85')
    // Taken off the list, a term goes back to what it was.
    await dialog.getByRole('button', { name: 'Процент покрытия' }).click()
    await dialog.getByRole('textbox', { name: 'Основание' }).fill('Рост просрочек')
    await shot(page, `cu-endorsement-${size.width}`)
    await fits(page, dialog)
    await dialog.getByRole('button', { name: 'Отправить страхователю' }).click()
    await expect(dialog).toHaveCount(0)
    expect(sent[0]!.body.p_changes).toEqual({ discretionary_limit: 30000 })
    await done()
  })
}
