/**
 * The recommended limit (credit_engine 0.5.0): the browser names the statement
 * and the service calculates and stores (0152); the card says which capacity decided and what was
 * taken off, and a limit of the former method says it must be recalculated.
 *
 * SHOT_DIR=… keeps screenshots. The network is SEALED.
 */

import { expect, test } from '@playwright/test'

import { loadFixture, replay } from '../layout/fixtures'
import { sealNetwork } from '../support/network'
import { stubBackend } from '../support/stub'

test.use({ launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined } })

type Row = Record<string, unknown>
const COMPANY = '0f5aed23-5628-4280-6d35-5e211fa9c15'

const rating = {
  score: 65.8, grade: 'C2', grade_label_key: 'grade.weak', data_coverage: 1, components: [], adjustments: [],
  warnings: [], engine_version: '0.5.0',
}
const limit = {
  suggested_limit: 90_000, currency: 'USD', model_used: 'equity_capacity', engine_version: '0.5.0',
  trace: [
    { model: 'equity_capacity', limit: 236_535, components: { material_capital: 15_769_000, share: 0.015 }, reasons: [] },
    { model: 'payables_capacity', limit: 238_300, components: { supplier_debt: 11_915_000, share: 0.02 }, reasons: [] },
    { model: 'grade_ceiling', limit: 300_000, components: { ceiling_usd: 300_000 }, reasons: [] },
  ],
  reasons: [],
  reductions: [
    { code: 'profit_fell', factor: 0.8 }, { code: 'equity_melted', factor: 0.85 },
    { code: 'unaudited', factor: 0.8 }, { code: 'free_zone', factor: 0.7 },
  ],
  reduction_factor: 0.3808,
}

for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`recommended limit: asked of the service, reductions shown @${size.width}`, async ({ browser }) => {
    const fixture = loadFixture('credit')!
    const recorded = replay(fixture)
    const context = await browser.newContext({ viewport: size })
    await sealNetwork(context)
    const asked: Row[] = []
    let refuse = true
    await context.route('**/rate', (r) => {
      asked.push({ body: r.request().postDataJSON() as Row, token: r.request().headers().authorization })
      return refuse
        ? r.fulfill({ status: 409, json: { detail: { code: 'rating_rate_missing', message: 'no rate' } } })
        : r.fulfill({ json: { assessment_id: 'new', rating, limit } })
    })
    await stubBackend(context, {
      lang: 'ru',
      user: fixture.user,
      roles: ['credit_analyst'],
      respond: (r) => {
        if (r.resource === 'user_roles') return { json: [{ role: 'credit_analyst' }] }
        if (r.resource === 'acting_role') return { json: 'credit_analyst' }
        if (r.resource === 'held_roles') return { json: ['credit_analyst'] }
        if (r.resource === 'rating_proposal_state') return { json: { pending: null, history: [], can_propose: true } }
        if (r.resource === 'rating_scorecard_of') return { json: null }
        if (r.resource === 'rating_proposals') return { json: [] }
        if (r.resource === 'buyer_adt_state') return { json: { enabled: false, live: null, block: null, history: [] } }
        if (r.resource === 'entity_beneficial_owners') return { json: [] }
        if (r.resource === 'credit_assessments' && r.method === 'POST') throw new Error('the browser stores no rating (0152)')
        const reply = recorded(r)
        if (r.resource === 'legal_entities' && r.url.searchParams.get('id') === `eq.${COMPANY}` && reply?.json) {
          const patch = (e: Row) => ({ ...e, legal_form: 'FZE' })
          return { ...reply, json: Array.isArray(reply.json) ? (reply.json as Row[]).map(patch) : patch(reply.json as Row) }
        }
        return reply
      },
    })
    const page = await context.newPage()
    // Both of the analyst's tools open over the card, whatever tab is read.
    await page.goto(`/entities/${COMPANY}`)
    await page.getByRole('button', { name: 'Задать рейтинг', exact: true }).click()
    await expect(page.getByRole('dialog').locator('[data-pillar]')).toHaveCount(4)
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Установить ADT', exact: true }).click()
    await expect(page.getByRole('dialog').getByText('Количество авторешений')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/card-${size.width}.png` })

    await page.goto(`/entities/${COMPANY}?tab=rating`)
    // The stored one is the former method's, and says so.
    await expect(page.getByText('рассчитан по прежней методике и завышен')).toBeVisible()
    const calculate = page.getByRole('button', { name: 'Рассчитать', exact: true })
    await calculate.click()
    await expect(page.getByRole('alert').filter({ hasText: 'Нет курса доллара' })).toBeVisible()
    refuse = false
    await calculate.click()

    await expect(page.getByText('доля капитала байера').first()).toBeVisible()
    await expect(page.getByText('рассчитан по прежней методике и завышен')).toHaveCount(0)
    await expect(page.getByText('Свободная зона, владельцы неизвестны')).toBeVisible()
    await expect(page.getByText('−62%')).toBeVisible()
    await page.getByText('Как рассчитан лимит').click()
    await expect(page.getByText('потолок для этого рейтинга')).toBeVisible()
    await expect(page.getByText('Нет курса доллара')).toHaveCount(0)
    // Which statement, as whom, and nothing else: the figures are the database's.
    expect(Object.keys(asked[1].body as Row)).toEqual(['statement_id'])
    expect(asked[1].token).toMatch(/^Bearer .+/)
    if (process.env.SHOT_DIR) {
      await page.getByText('Что уменьшило лимит').scrollIntoViewIfNeeded()
      await page.screenshot({ path: `${process.env.SHOT_DIR}/limit-${size.width}.png` })
    }
    await context.close()
  })
}
