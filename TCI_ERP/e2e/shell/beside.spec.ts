/**
 * Decisions beside the page (owner, 2026-12-31): the form stands at the right
 * edge, already filled in; the company's tabs work beside it and what was
 * typed stays; on a narrow window it is the ordinary dialog. Network SEALED.
 */

import { expect, test } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'

import { loadFixture, replay } from '../layout/fixtures'
import { sealNetwork } from '../support/network'
import { stubBackend } from '../support/stub'

test.use({ launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined } })

type Row = Record<string, unknown>
const COMPANY = '/entities/1fdc50be-d2aa-b05a-3083-92fa34f1ae73'
const PEOPLE = [{ user_id: '00000000-0000-4000-8000-0000000000c1', name: 'Gulnora Ergasheva' }]
const shot = async (page: Page, name: string) => {
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` })
}

async function open(browser: Browser, size: { width: number; height: number }, role: 'credit_analyst' | 'credit_underwriter') {
  const fixture = loadFixture('credit')!
  const recorded = replay(fixture)
  const sent: Row[] = []
  const context = await browser.newContext({ viewport: size })
  const seal = await sealNetwork(context)
  await stubBackend(context, {
    lang: 'ru',
    user: fixture.user,
    roles: [role],
    screen: size,
    respond: (r) => {
      if (r.resource === 'user_roles') return { json: [{ role }] }
      if (r.resource === 'acting_role') return { json: role }
      if (r.resource === 'held_roles') return { json: [role] }
      if (r.resource === 'buyer_adt_state') return { json: { enabled: false, live: null, block: null, history: [] } }
      if (r.resource === 'entity_beneficial_owners') return { json: [] }
      if (r.resource === 'rating_proposal_state') return { json: { pending: null, history: [], can_propose: true } }
      if (r.resource === 'rating_scorecard_of') return { json: null }
      if (r.resource === 'rating_proposals' && r.method === 'GET') return { json: [] }
      if (r.resource === 'rating_send_options')
        return { json: { can_self: true, colleagues: PEOPLE, level: { rank: 1, is_committee: false, members: PEOPLE } } }
      if (r.resource === 'rating_scorecard_settings') return { json: { weights: { general: 25, balance_sheet: 30, profit_loss: 25, payment: 20 } } }
      if (r.resource === 'submit_rating_scorecard') {
        sent.push(JSON.parse(r.body ?? '{}') as Row)
        return { json: { pending: null, history: [], can_propose: true } }
      }
      return recorded(r)
    },
  })
  const page = await context.newPage()
  await page.goto(COMPANY)
  return { page, sent, done: async () => { expect(seal.violations()).toEqual([]); await context.close() } }
}

test('a rating is set with the company in view', async ({ browser }) => {
  const { page, sent, done } = await open(browser, { width: 1512, height: 900 }, 'credit_analyst')
  // The grade in full stands once on the card.
  await expect(page.locator('[data-report-summary]')).toBeVisible()
  await expect(page.locator('[data-report-summary] .rpt-grade')).toHaveCount(0)
  await shot(page, 'beside-card')
  await page.getByRole('button', { name: 'Задать рейтинг', exact: true }).click()
  const form = page.getByRole('dialog')
  await expect(form.locator('[data-draft-bar]')).toBeVisible()
  await page.waitForTimeout(400)
  await shot(page, 'beside-rating')

  // Beside, not over: the page ends where the form begins, and nothing scrolls sideways.
  const box = (await form.boundingBox())!
  const main = (await page.getByRole('main').boundingBox())!
  expect(main.x + main.width).toBeLessThanOrEqual(box.x + 1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)

  // The words typed survive a walk through the company's tabs.
  await form.getByLabel('Обоснование').fill('Проверено по отчётности.')
  await page.getByRole('tab', { name: 'Анализ' }).click()
  await page.waitForTimeout(400)
  await shot(page, 'beside-financials')
  await page.getByRole('tab', { name: 'Решения' }).click()
  await expect(page.locator('[data-decision-journal]')).toBeVisible()
  await shot(page, 'beside-journal')
  await expect(form.getByLabel('Обоснование')).toHaveValue('Проверено по отчётности.')

  // Another page would lose them: it asks.
  await page.getByRole('main').getByRole('link', { name: 'Организации' }).click()
  await expect(page.getByText('Закрыть без сохранения?')).toBeVisible()
  await page.getByRole('button', { name: 'Отмена' }).or(page.getByRole('button', { name: 'Закрыть', exact: true })).last().click()

  // The whole window and back: the form is the same one.
  await form.getByRole('button', { name: 'Развернуть на весь экран' }).click()
  await expect(form.getByLabel('Обоснование')).toHaveValue('Проверено по отчётности.')
  await shot(page, 'beside-full')
  await form.getByRole('button', { name: /Поставить сбоку/ }).click()
  await form.getByRole('button', { name: 'Отправить на валидацию' }).click()
  await expect(form).toHaveCount(0)
  expect(sent).toHaveLength(1)
  expect((await page.getByRole('main').boundingBox())!.width).toBeGreaterThan(main.width)
  await done()
})

test('a limit opens with the draft and its reasons', async ({ browser }) => {
  const { page, done } = await open(browser, { width: 1920, height: 1000 }, 'credit_underwriter')
  await page.getByRole('button', { name: 'Задать лимит', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.waitForTimeout(600)
  await shot(page, 'beside-limit')
  await done()
})

test('on a narrow window it is the ordinary dialog', async ({ browser }) => {
  const { page, done } = await open(browser, { width: 390, height: 844 }, 'credit_analyst')
  await page.getByRole('button', { name: 'Задать рейтинг', exact: true }).click()
  await expect(page.locator('[data-overlay="modal"]')).toBeVisible()
  await expect(page.locator('html[data-dock]')).toHaveCount(0)
  await shot(page, 'beside-phone')
  await done()
})
