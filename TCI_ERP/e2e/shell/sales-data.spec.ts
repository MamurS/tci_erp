/**
 * The tools of sales and of the information manager: the submissions by turn
 * and by stage, a package typed and pasted, buyers matched to companies, one
 * list of the data desk's work, and a statement pasted onto the national
 * form — at 1440 px and on a phone, with no text past the edge of its box.
 *
 * SHOT_DIR=… keeps screenshots. The network is SEALED.
 */

import { expect, test } from '@playwright/test'
import type { Browser, Locator, Page } from '@playwright/test'
import { readFileSync } from 'node:fs'

import { loadFixture, replay } from '../layout/fixtures'
import { sealNetwork } from '../support/network'
import { stubBackend } from '../support/stub'

test.use({ launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined } })

type Row = Record<string, unknown>
const REQUEST = '38eb2ba9-a436-4c73-334b-bc5e6be7d416'
const WIDTHS = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const

const company = (id: string, name: string, over: Row = {}): Row => ({
  id, name, country_code: 'UZ', registration_number: null, industry_id: null, address: null, legal_form: null,
  financial_statements: [],
  created_at: '2026-01-10T08:00:00Z', ...over,
})
const COMPANIES = [
  company('c-alfa', 'Samarkand Textile Export MChJ', { registration_number: '301234567' }),
  company('c-beta', 'Fergana Cable Works AJ'),
  company('c-gamma', 'Almaty Stroy Invest', { country_code: 'KZ' }),
]
const buyer = (id: string, name: string, amount: number): Row => ({
  id, request_id: REQUEST, entity_id: null, proposed_name: name, requested_amount: amount, requested_payment_terms_days: 60,
  resolution_status: 'pending_entity', created_at: '2026-12-01T08:00:00Z', legal_entities: null,
})

/** The national form as the database serves it, from its own seed. */
function nationalForm() {
  const seed = JSON.parse(readFileSync('supabase/frameworks/UZ_NAS.json', 'utf8')) as {
    templates: { code: string; form_kind: string; fidelity: string; name: Record<string, string>; lines: Row[] }[]
  }
  const mappings: Row[] = []
  const templates = seed.templates.map((t) => ({
    id: t.code, code: t.code, framework_code: 'UZ_NAS', form_kind: t.form_kind, fidelity: t.fidelity, is_active: true,
    name_en: t.name.en, name_ru: t.name.ru, name_uz: t.name.uz, name_local: t.name.local,
    statement_template_lines: t.lines.map((l, i) => {
      const name = l.name as Record<string, string>
      const id = `${t.code}:${String(l.code)}`
      for (const m of [l.map].flat().filter(Boolean) as { column: string; sign: number }[])
        mappings.push({
          template_line_id: id, target_table: t.form_kind === 'balance_sheet' ? 'balance_sheet' : 'income_statement',
          target_column: m.column, sign: m.sign, statement_template_lines: { line_code: l.code, template_id: t.code },
        })
      return {
        id, line_code: l.code, section: l.section, indent_level: l.indent, is_subtotal: l.subtotal, is_deduction: l.negative,
        name_en: name.en, name_ru: name.ru, name_uz: name.uz, name_local: name.local, display_order: i, formula: l.formula, crosscheck_column: l.check,
      }
    }),
  }))
  return { templates, mappings }
}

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

const fits = async (page: Page, root: Locator) => {
  expect(await overflowing(root)).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
}

/** The recording with these tables answered here; every write is kept. */
async function open(
  browser: Browser,
  size: (typeof WIDTHS)[number],
  recording: 'sales' | 'info',
  tables: Record<string, Row[]>,
  patch: Record<string, Row> = {},
) {
  const fixture = loadFixture(recording)!
  const recorded = replay(fixture)
  const sent: { to: string; body: unknown }[] = []
  const context = await browser.newContext({ viewport: size })
  const seal = await sealNetwork(context)
  await stubBackend(context, {
    lang: 'ru',
    user: fixture.user,
    respond: (r) => {
      const writes = /^(create_insurance_request|resolve_request_buyer|resolve_buyer_proposal|reject_buyer_proposal|resolve_entity_request|release_decision)$/
      if (r.rpc ? writes.test(r.resource) : r.method !== 'GET' && r.method !== 'HEAD') {
        sent.push({ to: r.resource, body: r.body ? JSON.parse(r.body) : null })
        return { json: r.rpc ? { id: REQUEST } : r.single ? { id: 'new' } : [{ id: 'new' }] }
      }
      const rows = tables[r.resource]
      if (rows && r.method === 'GET') {
        const id = r.url.searchParams.get('id')?.replace(/^eq\./, '')
        const list = id ? rows.filter((x) => x.id === id) : rows
        return { json: r.single ? (list[0] ?? null) : list }
      }
      const reply = recorded(r)
      const over = patch[r.resource]
      if (!reply || !over || r.method !== 'GET') return reply
      const json = reply.json
      return { ...reply, json: Array.isArray(json) ? json.map((x) => ({ ...(x as Row), ...over })) : { ...(json as Row), ...over } }
    },
  })
  const page = await context.newPage()
  const done = async () => {
    expect(seal.violations()).toEqual([])
    await context.close()
  }
  return { page, sent, done }
}

for (const size of WIDTHS) {
  const at = `@${size.width}`

  test(`submissions by turn and by stage; a package pasted from Excel ${at}`, async ({ browser }) => {
    const { page, sent, done } = await open(browser, size, 'sales', { legal_entities: COMPANIES })
    await page.goto('/requests')
    await expect(page.getByRole('tab', { name: /Ваш ход/ })).toBeVisible()
    await shot(page, `sd-requests-${size.width}`)
    await page.getByRole('button', { name: 'По этапам' }).click()
    await expect(page).toHaveURL(/as=board/)
    await expect(page.locator('[data-board-card]').first()).toBeVisible()
    await shot(page, `sd-board-${size.width}`, true)
    await fits(page, page.locator('main'))

    await page.getByRole('button', { name: 'Новая заявка' }).click()
    const dialog = page.getByRole('dialog')
    const create = dialog.getByRole('button', { name: 'Создать черновик' })
    await expect(create).toBeDisabled()
    await dialog.getByRole('combobox').first().fill('Almaty')
    await page.getByRole('option', { name: /Almaty Stroy/ }).click()
    await dialog.getByText('USD', { exact: true }).click()
    await dialog.getByRole('button', { name: 'Вставить из Excel' }).click()
    await dialog
      .getByRole('textbox', { name: 'Вставить из Excel' })
      .fill('Наименование\tИНН\tЛимит\tОтсрочка\nSamarkand Textile\t301 234 567\t150 000\t60\nООО «Новый Байер»\t\t80 000\t90')
    await shot(page, `sd-paste-${size.width}`)
    await dialog.getByRole('button', { name: 'Добавить 2 байеров' }).click()
    await expect(dialog.locator('[data-package-row]')).toHaveCount(2)
    await expect(dialog.locator('[data-package-total]')).toContainText('230,000')
    await shot(page, `sd-new-${size.width}`)
    await fits(page, dialog)
    await create.click()
    await expect.poll(() => sent.length).toBe(1)
    expect(sent[0]).toMatchObject({
      to: 'create_insurance_request',
      body: {
        p_entity_id: 'c-gamma',
        p_currency_code: 'USD',
        p_buyers: [
          { entity_id: 'c-alfa', proposed_name: null, requested_amount: 150000, requested_payment_terms_days: 60 },
          { entity_id: null, proposed_name: 'ООО «Новый Байер»', requested_amount: 80000, requested_payment_terms_days: 90 },
        ],
      },
    })
    await done()
  })

  test(`buyers matched to companies, the package changed ${at}`, async ({ browser }) => {
    const { page, sent, done } = await open(
      browser,
      size,
      'sales',
      {
        legal_entities: COMPANIES,
        insurance_request_buyers: [buyer('b1', 'Samarkand Textile Export', 150000), buyer('b2', 'АО Fergana Cable Works', 90000), buyer('b3', 'Almaty Invest', 50000)],
      },
      { insurance_requests: { status: 'entity_resolution', currency_code: 'USD' } },
    )
    await page.goto(`/requests/${REQUEST}`)
    const link = page.getByRole('button', { name: 'Связать 2 совпадения' })
    await expect(link).toBeVisible()
    await shot(page, `sd-resolve-${size.width}`, true)
    await fits(page, page.locator('main'))
    await link.click()
    await expect.poll(() => sent.map((s) => s.body)).toEqual([
      { p_buyer_row_id: 'b1', p_entity_id: 'c-alfa' },
      { p_buyer_row_id: 'b2', p_entity_id: 'c-beta' },
    ])

    await page.getByRole('button', { name: 'Изменить пакет' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('button', { name: 'Сохранить пакет' })).toBeDisabled()
    await dialog.getByRole('textbox', { name: 'Лимит, строка 1' }).fill('175000')
    await dialog.getByRole('button', { name: 'Убрать строку 3' }).click()
    await shot(page, `sd-package-${size.width}`)
    await fits(page, dialog)
    await dialog.getByRole('button', { name: 'Сохранить пакет' }).click()
    await expect(dialog).toHaveCount(0)
    expect(sent.slice(2).map((s) => s.body)).toEqual([null, { requested_amount: 175000 }])
    await done()
  })

  test(`the data desk works one list ${at}`, async ({ browser }) => {
    const { page, sent, done } = await open(browser, size, 'info', {
      legal_entities: COMPANIES,
      insurance_request_buyers: [
        { ...buyer('b1', 'Samarkand Textile Export', 150000), insurance_requests: { request_number: 'IR-2026-0007', status: 'entity_resolution', currency_code: 'USD', legal_entities: { name: 'Global Trade LLC', country_code: 'UZ' } } },
      ],
      v_limit_request_queue: [
        { request_id: 'l1', status: 'information_gathering', buyer_entity_id: 'c-beta', buyer_name: 'Fergana Cable Works AJ', buyer_country: 'UZ', requested_amount: 250000, currency_code: 'USD', submitted_at: '2026-12-20T08:00:00Z', information_gaps: ['registration_number', 'address', 'no_statements'] },
      ],
    })
    await page.goto('/data')
    const rows = page.locator('tbody tr')
    await expect(rows.first()).toContainText('Fergana Cable Works')
    await expect(rows.first()).toContainText('250,000 USD')
    await shot(page, `sd-desk-${size.width}`)
    await fits(page, page.locator('main'))

    await rows.first().click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.locator('[data-company-data]')).toContainText('Нет свежей отчётности')
    await dialog.getByLabel('Регистрационный номер').fill('305555555')
    await shot(page, `sd-complete-${size.width}`)
    await fits(page, dialog)
    await dialog.getByRole('button', { name: 'Сохранить изменения' }).click()
    await expect(dialog).toHaveCount(0)
    expect(sent[0]).toMatchObject({ to: 'legal_entities', body: { registration_number: '305555555' } })

    await page.goto('/data?view=queue&item=buyer:b1')
    await expect(dialog).toContainText('IR-2026-0007')
    await shot(page, `sd-identify-${size.width}`)
    await fits(page, dialog)

    // A register asked by tax number, with our own key: signed in.
    const asked: { url: string; auth: string | undefined }[] = []
    await page.route('**/registry/**', async (route) => {
      const url = route.request().url()
      if (url.includes('/sources'))
        return route.fulfill({ json: [{ source: 'gleif', countries: null, available: true }, { source: 'orginfo', countries: ['UZ'], available: true }, { source: 'companies_house', countries: ['GB'], available: true }] })
      asked.push({ url, auth: route.request().headers().authorization })
      return route.fulfill({ json: { records: url.includes('orginfo') ? [{ source: 'orginfo', source_id: '309341709', name: 'SAMARKAND TEXTILE EXPORT MCHJ', country_code: 'UZ', registration_number: '309341709', address: 'Samarqand', legal_form: 'MChJ', status: 'active', founded_date: '2022-01-14', url: null }] : [] } })
    })
    await page.reload()
    const register = dialog.getByRole('group', { name: 'Реестр' }).or(dialog.getByRole('radiogroup', { name: 'Реестр' })).or(dialog.getByRole('tablist', { name: 'Реестр' }))
    await expect(register.getByText('Companies House')).toHaveCount(0)
    await register.getByText('Orginfo (Узбекистан)').click()
    await dialog.getByLabel('ИНН, 9 цифр').fill('309341709')
    await dialog.getByRole('button', { name: 'Найти', exact: true }).last().click()
    await expect(dialog.getByText('SAMARKAND TEXTILE EXPORT MCHJ', { exact: true })).toBeVisible()
    expect(asked.at(-1)?.auth).toMatch(/^Bearer .+/)
    await shot(page, `sd-register-${size.width}`)
    await fits(page, dialog)
    await dialog.getByRole('button', { name: 'Это она' }).first().click()
    await expect.poll(() => sent.at(-1)).toMatchObject({ to: 'resolve_request_buyer', body: { p_buyer_row_id: 'b1', p_entity_id: 'c-alfa' } })
    await done()
  })

  test(`a statement pasted onto the national form ${at}`, async ({ browser }) => {
    const { templates, mappings } = nationalForm()
    const { page, sent, done } = await open(browser, size, 'info', {
      legal_entities: COMPANIES,
      currencies: [{ code: 'UZS' }, { code: 'USD' }],
      country_reporting_frameworks: [{ reporting_frameworks: { code: 'UZ_NAS', kind: 'national_gaap', name_en: 'UZ NAS', name_ru: 'НСБУ Узбекистана', name_uz: 'O‘z BHMS', short_name: 'НСБУ' } }],
      statement_templates: templates,
      ifrs_mappings: mappings,
      financial_statements: [
        { id: 's1', entity_id: 'c-alfa', statement_kind: 'annual', fiscal_year: 2024, fiscal_quarter: null, period_end_date: '2024-12-31', currency_code: 'UZS', unit: 'thousands', accounting_basis: 'local', template_id: 'UZ_NAS_F1', report_type: 'statutory', audited: false, mapping_status: 'mapped', balance_sheets: null, income_statements: null },
      ],
      local_statement_values: [{ template_line_id: 'UZ_NAS_F1:012', amount: 4200000 }],
    })
    await page.goto('/entities/c-alfa/statements/new')
    await page.getByLabel('Финансовый год').fill('2025')
    const fields = page.locator('[data-entry-field]')
    await expect(fields.first()).toBeVisible()
    if (size.width > 1000) await expect(page.getByText('4,200,000', { exact: true })).toBeVisible()

    await page.getByRole('button', { name: 'Вставить из Excel' }).first().click()
    const dialog = page.getByRole('dialog')
    await dialog
      .getByRole('textbox')
      .fill('Показатели\tКод\tНа начало 2024\tНа конец 2025\nОсновные средства\t010\t9 000 000\t9 500 000\nИзнос\t011\t(4 800 000)\t(5 000 000)\nНеизвестная строка\t999\t1\t2\nДенежные средства\t320\t100 000\t250 000')
    await expect(dialog.getByRole('button', { name: 'Внести 3 строки' })).toBeVisible()
    await expect(dialog).toContainText('Неизвестная строка')
    await shot(page, `sd-paste-statement-${size.width}`)
    await fits(page, dialog)
    await dialog.getByRole('button', { name: 'Внести 3 строки' }).click()
    await expect(fields.nth(1)).toHaveValue('5,000,000')

    // Enter walks the lines; the empty totals are counted, not typed.
    await fields.first().focus()
    await page.keyboard.press('Enter')
    await expect(fields.nth(1)).toBeFocused()
    await page.getByRole('button', { name: 'Посчитать пустые итоги' }).click()
    await expect(fields.nth(2)).toHaveValue('4,500,000')
    const bar = page.locator('[data-entry-bar]')
    await expect(bar).toBeInViewport()
    await shot(page, `sd-statement-${size.width}`)
    await fits(page, page.locator('main'))
    await bar.getByRole('button', { name: 'Сохранить отчётность' }).click()
    await expect(page).toHaveURL(/entities\/c-alfa\?tab=financials/)
    expect(sent[0]).toMatchObject({ to: 'financial_statements', body: { fiscal_year: 2025, period_end_date: '2025-12-31', accounting_basis: 'local' } })
    await done()
  })
}
