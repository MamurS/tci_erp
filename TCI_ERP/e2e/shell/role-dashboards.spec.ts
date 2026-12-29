/**
 * Every role has its own dashboard: its panels and nobody else's, every row
 * leading to its object, nothing wider than the screen on a phone.
 */

import { expect, test } from '@playwright/test'

import { sealNetwork } from '../support/network'
import { stubBackend } from '../support/stub'
import type { StubReply, StubRequest } from '../support/stub'
import { loadFixture, replay } from '../layout/fixtures'

const day = (offset: number) => new Date(Date.now() + 5 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10)
const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

/** What the recordings, older than these panels, do not hold. */
const EXTRA: Record<string, unknown> = {
  v_sector_grades: ['Construction|C|true', 'Food retail||false', 'Textiles|B|false'].map((s, i) => {
    const [name, grade, overdue] = s.split('|')
    return { sector_id: ID(i + 1), industry_code: `i${i}`, name_en: name, name_ru: name, name_uz: name, analyst_id: null, grade: grade || null, stale: false, overdue: overdue === 'true', pending: false, buyers_with_limits: 5 - i }
  }),
  sanctions_matches: [
    { id: ID(11), entity_id: ID(12), subject_name: 'DEMO Example Trading', matched_name: 'EXAMPLE TRADING LLC', list_key: 'ofac_sdn', score: 0.82 },
  ],
  v_commercial_offers: [
    { id: ID(21), offer_number: 'KP-2026-0007', entity_name: 'DEMO Orient Textile', effective_status: 'viewed', valid_until: day(9) },
    { id: ID(22), offer_number: 'KP-2026-0003', entity_name: 'DEMO Silk Road Foods', effective_status: 'expired', valid_until: day(-3) },
  ],
  v_admin_users: ['admin', 'sales', 'sales', 'credit_underwriter', 'claims', ''].map((role, i) => ({
    user_id: ID(30 + i), email: `u${i}@demo.invalid`, roles: role ? [role] : [], disabled: false, created_at: '2026-01-01', must_change_password: false,
  })),
  v_admin_user_security: [{ user_id: ID(30), email: 'u0@demo.invalid', mfa_factors: 0, sessions: 1, locked: false, failures_in_window: 0 }],
  v_admin_security_alerts: [],
  v_sanctions_lists: ['ofac_sdn', 'un', 'eu', 'uk'].map((list_key, i) => ({
    list_key, required: true, import_id: ID(40 + i), published_at: day(-10 * i), stale: i === 3,
  })),
  v_country_risk: [{ country_code: 'DE', latest_import_effective: day(-60), latest_import_at: day(-59), import_stale: false }],
  v_collection_cases: [
    { id: ID(51), case_number: 'COL-2026-0001', debtor_name: 'DEMO Example Trading', policyholder_name: 'DEMO Orient Textile', stage: 'amicable', currency_code: 'USD', remaining: 48000, next_action: 'Позвонить о втором платеже', next_on: day(-1), limitation_on: day(900), last_step_on: day(-9), plan_missed: null, closed_at: null, rate_uzs: 12000 },
  ],
  payment_permit_list: [
    { id: ID(61), kind: 'claim', claim_id: ID(62), claim_number: 'CL-2026-0001', policy_id: ID(63), policy_number: 'TCI-2026-0001', entity_id: ID(64), entity_name: 'DEMO Orient Textile', block: 'company', amount: 42000, currency_code: 'USD', reason: 'x', requested_by: ID(65), requester: null, requested_at: '2026-12-01T00:00:00Z', status: 'requested', closed_at: null, flags: [], answers: [] },
  ],
  fx_feed_days: [],
  fx_rates: [{ currency_code: 'USD', rate_to_uzs: 12650, rate_date: day(-200), source: 'manual' }],
}

const CASES = [
  { role: 'credit_underwriter', fixture: 'credit', panels: ['Заявки к решению', 'Лимиты под наблюдением', 'Группы у предела и сверх лимита'] },
  { role: 'credit_analyst', fixture: 'credit', panels: ['Рейтинги к работе', 'Возможные санкционные совпадения', 'Сектора к пересмотру'] },
  { role: 'commercial_underwriter', fixture: 'commercial', panels: ['На коммерческом рассмотрении', 'Самая высокая убыточность', 'Полисы к продлению'] },
  { role: 'sales', fixture: 'commercial', panels: ['Ваш ход по заявкам', 'Заявки по этапам', 'Предложения у клиентов'] },
  { role: 'claims', fixture: 'claims', panels: ['Претензии: рассмотреть или выплатить', 'Взыскание долгов', 'Самые давние просрочки'] },
  { role: 'information_manager', fixture: 'info', panels: ['Запросы данных', 'Лимиты ждут ваших данных', 'Организации, которым не хватает данных'] },
  { role: 'general_director', fixture: 'claims', panels: ['Разрешения на выплату'] },
  { role: 'finance_director', fixture: 'claims', panels: ['Разрешения на выплату'] },
  { role: 'admin', fixture: 'commercial', panels: ['Внешние данные, на которых держатся решения', 'Пользователи по ролям', 'Портфель коротко'] },
] as const
/** The directors read these beside the desks they belong to. */
const SHARED = ['Претензии: рассмотреть или выплатить', 'Портфель коротко']
const ALL = [...new Set(CASES.flatMap((c) => c.panels))]

for (const c of CASES) {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    test(`${c.role} at ${viewport.width}`, async ({ browser }) => {
      const fixture = loadFixture(c.fixture)
      const credit = loadFixture('credit')
      const overdues = loadFixture('commercial')
      test.skip(!fixture || !credit || !overdues, 'no recorded fixtures')
      if (!fixture || !credit || !overdues) return
      const context = await browser.newContext({ viewport })
      const seal = await sealNetwork(context)
      const books = [fixture, credit, overdues].map(replay)
      const respond = (r: StubRequest): StubReply | undefined => {
        if (r.resource in EXTRA) return { json: EXTRA[r.resource] }
        if (r.resource === 'user_roles' || r.rpc) return undefined
        for (const book of books) {
          const reply = book(r)
          if (reply) return reply
        }
        return undefined
      }
      await stubBackend(context, { lang: 'ru', roles: [c.role], respond })
      const page = await context.newPage()
      const errors: string[] = []
      page.on('pageerror', (e) => errors.push(e.message))
      await page.goto('/')
      for (const title of c.panels) await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
      await expect(page.getByRole('heading', { name: 'Требует вашего внимания' })).toBeVisible()
      for (const title of ALL.filter((x) => !(c.role.endsWith('director') && SHARED.includes(x)) && !(c.panels as readonly string[]).includes(x) && x !== 'Полисы к продлению' && x !== 'Самые давние просрочки'))
        await expect(page.getByRole('heading', { name: title, exact: true })).toHaveCount(0)
      await page.waitForLoadState('networkidle')
      if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/dash-${c.role}-${viewport.width}.png`, fullPage: true })
      // The book by grade: the chosen figure leads on its bar, the other one
      // goes to the far end; no row moves.
      const switcher = page.getByRole('radio', { name: 'Экспозиция' }).or(page.getByRole('button', { name: 'Экспозиция' }))
      if (await switcher.count()) {
        const list = page.getByRole('list', { name: 'Портфель по рейтингу' })
        const rows = () =>
          list.locator('li').evaluateAll((els) =>
            els.map((li) => ({
              top: Math.round(li.getBoundingClientRect().top - li.parentElement!.getBoundingClientRect().top),
              figures: [...li.querySelectorAll(':scope > span > span:not([data-bar])')].map((e) => e.textContent),
            })),
          )
        const link = page.getByRole('link', { name: /с рейтингом$|UZS всего$/ })
        await expect(link).toHaveText(/организац/)
        const before = await rows()
        for (const r of before) expect(r.figures).toEqual([expect.stringMatching(/байер/)])
        await switcher.first().click()
        // Only the chosen measure is shown, its total is in the link, and no line moves.
        await expect(link).toHaveText(/UZS всего/)
        const after = await rows()
        expect(after.map((r) => r.top)).toEqual(before.map((r) => r.top))
        for (const r of after) expect(r.figures).toEqual([expect.not.stringMatching(/байер/)])
        if (process.env.SHOT_DIR) await list.locator('..').screenshot({ path: `${process.env.SHOT_DIR}/mix-${viewport.width}.png` })
      }
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(wide).toBeLessThanOrEqual(0)
      expect(await page.locator('main').innerText()).not.toMatch(/dashboard\.|undefined|NaN/)
      expect(errors).toEqual([])
      expect(seal.violations()).toEqual([])
      await context.close()
    })
  }
}
