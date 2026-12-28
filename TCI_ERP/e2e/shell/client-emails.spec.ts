/**
 * Letters to clients (0130): the admin's switch, mailbox and log, and the
 * portal user's own choice — at 1440 px and on a phone, nothing past the edge
 * of the window. The network is SEALED.
 */

import { expect, test } from '@playwright/test'
import type { Browser } from '@playwright/test'

import { sealNetwork } from '../support/network'
import { stubBackend } from '../support/stub'

test.use({ launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined } })

type Row = Record<string, unknown>
const NOTICE = {
  notice_key: 'limit:1', kind: 'limit_reduced', severity: 'critical', at: '2026-12-28T05:00:00Z', policy_number: 'TCI-2026-0007', object_id: 'o',
  params: { buyer: 'ООО «Очень длинное название покупателя из Казахстана»', amount: 1250000, currency: 'USD', previous: 2000000 },
}
const mail = (id: string, status: string, over: Row = {}): Row => ({
  id, created_at: '2026-12-28T05:01:00Z', sent_at: status === 'sent' ? '2026-12-28T05:05:00Z' : null,
  address: 'very.long.address.of.the.accountant@policyholder-company.example', person: 'Анна Каримова', company: 'Tashkent Cotton Export',
  language: 'ru', severity: 'critical', status, attempts: 1, last_error: null, notices: [NOTICE], ...over,
})

async function open(browser: Browser, size: { width: number; height: number }, role: string, path: string) {
  const context = await browser.newContext({ viewport: size })
  await sealNetwork(context)
  const sent: { fn: string; body: Row }[] = []
  let enabled = false
  let failed = true
  await context.route('**/mail/**', async (route) => {
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    const json = route.request().url().includes('/status')
      ? { configured: true, missing: [], sender: 'tci@example.com', sender_name: 'TCI', reply_to: '' }
      : { address: 'admin@example.com' }
    return route.fulfill({ json, headers })
  })
  await stubBackend(context, {
    lang: 'ru',
    roles: [role],
    respond: (r) => {
      const body = () => JSON.parse(r.body ?? '{}') as Row
      if (r.resource === 'client_email_state')
        return { json: { enabled, since: enabled ? '2026-12-28T04:00:00Z' : null, recipients: 14, sent: 37, waiting: 1, waiting_since: '2026-12-28T05:00:00Z', failed: failed ? 1 : 0 } }
      if (r.resource === 'client_email_log')
        return { json: [mail('a', failed ? 'failed' : 'queued', { last_error: 'recipient_refused 550' }), mail('b', 'sent', { notices: [NOTICE, NOTICE, NOTICE] })] }
      if (r.resource === 'client_email_settings') return { json: { enabled: true, level: 'all', language: 'ru' } }
      if (r.resource === 'set_client_emails') { enabled = body().p_on === true; sent.push({ fn: r.resource, body: body() }); return { json: enabled } }
      if (r.resource === 'retry_client_email') { failed = false; sent.push({ fn: r.resource, body: body() }); return { json: null } }
      if (r.resource === 'user_profiles' && r.body) { sent.push({ fn: 'profile', body: body() }); return { json: [] } }
      return undefined
    },
  })
  const page = await context.newPage()
  await page.goto(path)
  return { context, page, sent }
}

for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`admin switches the letters on and sends one again at ${size.width} px`, async ({ browser }) => {
    const { context, page, sent } = await open(browser, size, 'admin', '/admin?tab=emails')
    await expect(page.locator('[data-email="failed"]')).toContainText('Адрес не принят')
    await expect(page.locator('[data-email="sent"]')).toContainText('и ещё 2')
    await page.getByRole('button', { name: 'Отправить пробное письмо себе' }).click()
    await expect(page.getByText(/admin@example\.com/)).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/emails-${size.width}.png`, fullPage: true })

    await page.getByRole('button', { name: 'Отправить снова' }).click()
    await expect(page.locator('[data-email="queued"]')).toBeVisible()
    await page.getByRole('button', { name: 'Включить письма' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('14')
    await dialog.getByRole('button', { name: 'Включить письма' }).click()
    await expect(page.getByText(/Письма включены с/)).toBeVisible()
    expect(sent).toEqual([
      { fn: 'retry_client_email', body: { p_id: 'a' } },
      { fn: 'set_client_emails', body: { p_on: true } },
    ])
    await context.close()
  })

  test(`a policyholder chooses what to be written about at ${size.width} px`, async ({ browser }) => {
    const { context, page, sent } = await open(browser, size, 'client', '/portal/account')
    const panel = page.locator('[data-email-settings]')
    await panel.getByText('Только о срочном').click()
    await expect.poll(() => sent.at(-1)?.body).toEqual({ notice_email_level: 'critical', notice_email_language: 'ru' })
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/emails-portal-${size.width}.png`, fullPage: true })
    await context.close()
  })
}
