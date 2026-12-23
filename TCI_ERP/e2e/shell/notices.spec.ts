/**
 * The portal's notices (0100): a withdrawn limit stands above every page
 * until the policyholder answers it, the bell counts what is unread, and
 * opening the list records the ordinary ones — on a desktop and on a phone.
 */

import { expect, test } from '@playwright/test'

import { sealNetwork } from '../support/network'
import { stubBackend } from '../support/stub'
import { loadFixture, replay } from '../layout/fixtures'

const REVOKED = 'limit:00000000-0000-4000-8000-000000000001'
const DISPUTED = 'declaration:00000000-0000-4000-8000-000000000002:disputed'
const base = { policy_id: null, policy_number: 'TCI-2026-0001', object_id: '00000000-0000-4000-8000-000000000001', seen_at: null, unread: true }
const FEED = [
  {
    ...base,
    notice_key: REVOKED,
    kind: 'limit_revoked',
    severity: 'critical',
    at: '2026-12-23T08:00:00Z',
    params: { buyer: 'Istanbul Tekstil A.Ş.', amount: null, currency: 'USD', previous: 60000, previous_currency: 'USD', until: null },
  },
  {
    ...base,
    notice_key: DISPUTED,
    kind: 'declaration_disputed',
    severity: 'important',
    at: '2026-12-20T08:00:00Z',
    params: { from: '2026-11-01', to: '2026-11-30' },
  },
]

for (const [name, viewport] of [
  ['desktop', { width: 1440, height: 900 }],
  ['phone', { width: 390, height: 844 }],
] as const) {
  test(`notices: a withdrawn limit is told on every page until answered (${name})`, async ({ browser }) => {
    const fixture = loadFixture('client')
    test.skip(!fixture, 'no client fixture')
    if (!fixture) return
    const context = await browser.newContext({ viewport })
    const seal = await sealNetwork(context)
    const seen = new Map<string, string>()
    const calls: string[][] = []
    const recorded = replay(fixture)
    await stubBackend(context, {
      lang: 'ru',
      user: fixture.user,
      respond: (request) => {
        if (request.rpc && request.resource === 'client_notices')
          return { json: FEED.map((n) => ({ ...n, seen_at: seen.get(n.notice_key) ?? null, unread: !seen.has(n.notice_key) })) }
        if (request.rpc && request.resource === 'client_mark_notices_seen') {
          const { p_keys: keys } = JSON.parse(request.body ?? '{}') as { p_keys: string[] }
          calls.push(keys)
          for (const key of keys) seen.set(key, '2026-12-23T09:05:00Z')
          return { json: keys.length }
        }
        return recorded(request)
      },
    })
    const page = await context.newPage()
    try {
      await page.goto('/portal/declarations')
      // One row of header on a phone, bell and menu included.
      const header = await page.locator('header').first().boundingBox()
      if (name === 'phone') expect(header?.height ?? 0).toBeLessThan(90)
      const alert = page.locator('[data-critical-notices]')
      await expect(alert).toContainText('Лимит на байера Istanbul Tekstil A.Ş. отозван')
      await expect(alert).toContainText('не покрываются')
      await expect(page.getByTestId('notice-bell')).toContainText('2')
      if (process.env.NOTICE_SHOTS) await page.screenshot({ path: `${process.env.NOTICE_SHOTS}/bar-${name}.png` })

      // The list: the ordinary notice is recorded, the critical one waits.
      await page.getByTestId('notice-bell').click()
      await expect(page).toHaveURL(/\/portal\/notices$/)
      await expect(alert).toHaveCount(0)
      await expect.poll(() => calls).toEqual([[DISPUTED]])
      await expect(page.getByTestId('notice-bell')).toContainText('1')
      if (process.env.NOTICE_SHOTS) await page.screenshot({ path: `${process.env.NOTICE_SHOTS}/list-${name}.png` })
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width)

      await page.getByRole('button', { name: 'Ознакомлен' }).click()
      await expect.poll(() => calls).toEqual([[DISPUTED], [REVOKED]])
      await expect(page.locator('[data-notice="limit_revoked"]')).toContainText('прочитано')
      await expect(page.getByRole('button', { name: 'Ознакомлен' })).toHaveCount(0)
      expect(seal.violations()).toEqual([])
    } finally {
      await context.close()
    }
  })
}
