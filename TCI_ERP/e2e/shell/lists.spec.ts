/**
 * Lists: the search as conditions that come off one by one and a view kept
 * under a name; in the portal, whole lists of limits and turnover from Excel
 * and an overdue account on a buyer without a limit — at 1440 px and on a phone.
 *
 * SHOT_DIR=… keeps screenshots. The network is SEALED.
 */

import { expect, test } from '@playwright/test'
import type { Browser, Locator, Page } from '@playwright/test'

import { loadFixture, replay } from '../layout/fixtures'
import type { DemoRole } from '../layout/screens'
import { sealNetwork } from '../support/network'
import { stubBackend } from '../support/stub'

test.use({ launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined } })

type Row = Record<string, unknown>
const WIDTHS = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const

const shot = async (page: Page, name: string) => {
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` })
}
const fits = async (page: Page, box: Locator) => {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width)
  const over = await box.evaluate((el) => el.scrollWidth - el.clientWidth)
  expect(over).toBeLessThanOrEqual(1)
}

async function open(browser: Browser, size: { width: number; height: number }, role: DemoRole, rows: Record<string, Row[]> = {}) {
  const fixture = loadFixture(role)!
  const recorded = replay(fixture)
  const sent: { to: string; body: Row }[] = []
  let views: unknown = []
  const context = await browser.newContext({ viewport: size })
  const seal = await sealNetwork(context)
  await stubBackend(context, {
    lang: 'ru',
    user: fixture.user,
    respond: (r) => {
      const body = r.body ? (JSON.parse(r.body) as Row) : {}
      if (r.resource === 'user_profiles' && r.method === 'PATCH' && 'ui_saved_views' in body) {
        views = body.ui_saved_views
        return { json: null }
      }
      if (r.resource === 'user_profiles' && r.url.searchParams.get('select') === 'ui_saved_views') return { json: { ui_saved_views: views } }
      if (r.resource === 'client_match_buyers') {
        const known: Record<string, string> = { '301234567': 'b-1', '302345678': 'b-2' }
        const asked = body.p_rows as { registration_number: string | null }[]
        return {
          json: asked.flatMap((a, i) => {
            const id = known[(a.registration_number ?? '').replace(/\s/g, '')]
            return id ? [{ ord: i + 1, entity_id: id, name: id === 'b-1' ? 'Samarkand Textile Export MChJ' : 'Fergana Cable Works AJ', country_code: 'UZ', registration_number: a.registration_number }] : []
          }),
        }
      }
      if (r.resource === 'client_request_limits') {
        sent.push({ to: r.resource, body })
        return {
          json: (body.p_rows as Row[]).map((_, i) =>
            i === 1 ? { ord: 2, kind: 'refused', reason: 'cover_not_available: company' } : { ord: i + 1, kind: 'request', id: `r${i}` },
          ),
        }
      }
      if (r.resource === 'client_search_entities') return { json: [{ id: 'b-9', name: 'Bukhara Silk Road MChJ', country_code: 'UZ', registration_number: '305555555' }] }
      if (r.rpc && /^client_(save_declaration_lines|file_noa)$/.test(r.resource)) {
        sent.push({ to: r.resource, body })
        return { json: { result: 'ok' } }
      }
      const over = rows[r.resource]
      if (over && r.method === 'GET') return { json: r.single ? (over[0] ?? null) : over }
      return recorded(r)
    },
  })
  const page = await context.newPage()
  const done = async () => {
    expect(seal.violations()).toEqual([])
    await context.close()
  }
  return { page, sent, done }
}

test('two filters pressed at once both hold', async ({ browser }) => {
  const { page, done } = await open(browser, WIDTHS[0], 'commercial')
  /** Pressed one after another before the screen is drawn again. */
  const press = (...names: RegExp[]) =>
    page.evaluate((patterns) => {
      const all = [...document.querySelectorAll<HTMLElement>('main button')]
      for (const p of patterns) all.find((b) => new RegExp(p).test(b.textContent ?? ''))!.click()
    }, names.map((n) => n.source))
  await page.goto('/agenda?view=list')
  await expect(page.getByRole('toolbar', { name: 'Фильтры' }).or(page.locator('[data-tour="agenda-chips"]')).first()).toBeVisible()
  const family = page.locator('[data-tour="agenda-chips"] button').nth(2)
  const label = (await family.textContent())!.replace(/\d+$/, '')
  await press(/^Мне|^Мои|^Назначен/, new RegExp(`^${label}`))
  await expect.poll(() => new URL(page.url()).searchParams.get('family')).toBeTruthy()
  const now = new URL(page.url()).searchParams
  expect([now.get('mine'), now.get('view')]).toEqual(['1', 'list'])
  await done()
})

test('a condition is a chip that comes off by itself; the list as it stands is kept as a view', async ({ browser }) => {
  const { page, done } = await open(browser, WIDTHS[0], 'commercial')
  await page.goto('/policies?view=registry')
  const rows = page.locator('main tbody tr')
  // the rows themselves, not their placeholders
  await expect(rows.first()).toContainText(/\d/)
  const all = await rows.count()
  const field = page.locator('[data-global-search]')
  const chips = page.locator('[data-search-chips] li')
  await field.pressSequentially('USD, active')
  await expect(chips).toHaveText(['USD'])
  await expect(field).toHaveValue('active')
  await field.fill('акт')
  await field.press('Enter')
  await expect(chips).toHaveText(['USD', 'акт'])
  await expect(field).toHaveValue('')
  await shot(page, 'ls-chips')
  await field.press('Backspace')
  await expect(chips).toHaveText(['USD'])
  await expect(rows).not.toHaveCount(0)
  const narrowed = await rows.count()
  expect(narrowed).toBeLessThanOrEqual(all)

  await page.getByRole('button', { name: 'Мои виды' }).click()
  const menu = page.getByRole('dialog', { name: 'Мои виды' })
  await expect(menu.getByRole('textbox', { name: 'Название вида' })).toHaveValue('USD')
  await menu.getByRole('textbox', { name: 'Название вида' }).fill('Долларовые полисы')
  await menu.getByRole('button', { name: 'Сохранить' }).click()

  await page.getByRole('button', { name: 'Убрать условие «USD»' }).click()
  await expect(chips).toHaveCount(0)
  await expect(rows).toHaveCount(all)

  // kept on the server: there after a reload
  await page.reload()
  await page.getByRole('button', { name: 'Мои виды' }).click()
  await shot(page, 'ls-views')
  await menu.getByRole('button', { name: 'Долларовые полисы', exact: true }).click()
  await expect(chips).toHaveText(['USD'])
  await expect(rows).toHaveCount(narrowed)
  await page.locator('[data-saved-views]').click()
  await menu.getByRole('button', { name: 'Удалить вид «Долларовые полисы»' }).click()
  await expect(menu).toContainText('сохраните их здесь')
  await done()
})

for (const size of WIDTHS) {
  const at = `@${size.width}`

  test(`limits asked for as a list ${at}`, async ({ browser }) => {
    const { page, sent, done } = await open(browser, size, 'client', { v_client_limit_requests: [] })
    await page.goto('/portal/limits')
    await page.getByRole('button', { name: 'Список из Excel' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('textbox').first().fill(
      'Байер\tИНН\tЛимит\tОтсрочка\nSamarkand\t301 234 567\t150 000\t60\nFergana Cable\t302345678\t90 000\t30\nООО Новый Байер\t\t40 000\t45\nСамарканд ещё раз\t301234567\t1 000\t\nБез суммы\t\t\t',
    )
    await expect(dialog.locator('tbody tr')).toHaveCount(5)
    await expect(dialog).toContainText('К отправке 3 из 5')
    await expect(dialog.getByText('Повтор в списке')).toBeVisible()
    await shot(page, `ls-limits-${size.width}`)
    await fits(page, dialog)
    await dialog.getByRole('button', { name: 'Запросить 3 лимита' }).click()
    await expect(dialog.locator('[data-list-answer]')).toContainText('Отправлено 2 запроса')
    await expect(dialog.locator('[data-list-answer]')).toContainText('Fergana Cable Works AJ')
    await shot(page, `ls-answer-${size.width}`)
    expect(sent[0]?.body.p_rows).toEqual([
      { entity_id: 'b-1', proposed_name: null, registration_number: null, amount: 150000, payment_terms_days: 60 },
      { entity_id: 'b-2', proposed_name: null, registration_number: null, amount: 90000, payment_terms_days: 30 },
      { entity_id: null, proposed_name: 'ООО Новый Байер', registration_number: null, amount: 40000, payment_terms_days: 45 },
    ])
    await done()
  })

  test(`turnover as a list; an overdue account on a buyer without a limit ${at}`, async ({ browser }) => {
    const policy = (loadFixture('client')!.responses && Object.entries(loadFixture('client')!.responses).find(([k]) => k.includes('v_client_policies'))?.[1].json) as Row[]
    const active = policy.find((p) => p.status === 'active')!
    const { page, sent, done } = await open(browser, size, 'client', {
      v_client_policies: [active, { ...active, id: 'second', policy_number: 'TCI-2026-0099' }],
      v_client_declarations: [
        {
          id: 'd1', policy_id: 'second', policy_number: 'TCI-2026-0099', period_start: '2026-11-01', period_end: '2026-11-30', status: 'draft',
          currency_code: 'USD', total_insurable_turnover: 0, note: null, superseded: false, covered_turnover: null, uncovered_excess: null, line_count: 0,
          premium_amount: null, premium_rate_used: null, dispute_note: null,
        },
      ],
      v_client_declaration_lines: [],
    })
    await page.goto('/portal/declarations')
    await expect(page.getByRole('combobox', { name: 'Полис' })).toBeVisible()
    await page.locator('main tbody tr').first().click()
    await page.getByRole('button', { name: 'Список из Excel' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('textbox').first().fill('Байер\tИНН\tОборот\nSamarkand\t301234567\t12 500,50\nНеизвестный\t\t700')
    await expect(dialog.getByText('Нет в реестре')).toBeVisible()
    await shot(page, `ls-turnover-${size.width}`)
    await fits(page, dialog)
    await dialog.getByRole('button', { name: 'Внести 1 строку' }).click()
    await expect(dialog).toHaveCount(0)
    expect(sent[0]).toEqual({ to: 'client_save_declaration_lines', body: { p_declaration_id: 'd1', p_rows: [{ entity_id: 'b-1', turnover: 12500.5 }] } })

    await page.goto('/portal/overdues')
    await page.getByRole('combobox', { name: 'Полис' }).selectOption('second')
    await page.getByRole('combobox', { name: 'Байер' }).fill('Bukhara')
    await page.locator('[data-other-companies] button').first().click()
    await page.getByRole('textbox', { name: /^Просрочено/ }).fill('5000')
    await shot(page, `ls-overdue-${size.width}`)
    await fits(page, page.locator('main'))
    await done()
  })
}
