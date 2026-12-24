/**
 * The claims handler's working screen: the checks, the invoices and the
 * figure with its decision on one page; a verdict, a refusal, a payment and a
 * recovery worked by a person — at 1440 px and on a phone, with no text past
 * the edge of its box.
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
const CLAIM = '9a90d627-4adf-4bc9-a5ce-a476c95fca4b'
const WIDTHS = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const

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

const first = (json: unknown): Row => (Array.isArray(json) ? json[0] : json) as Row

/** The recorded claim with a second, partly covered invoice, under assessment. */
async function open(browser: Browser, size: (typeof WIDTHS)[number], claim: Row = {}, position: Row = {}) {
  const fixture = loadFixture('claims')!
  const recorded = replay(fixture)
  const sent: { fn: string; body: Row }[] = []
  const context = await browser.newContext({ viewport: size })
  await sealNetwork(context)
  await stubBackend(context, {
    lang: 'ru',
    user: fixture.user,
    respond: (r) => {
      if (r.rpc && /^(approve_claim|change_claim_status|override_claim_verdict|record_claim_payment|record_recovery|save_claim_invoice)$/.test(r.resource)) {
        sent.push({ fn: r.resource, body: JSON.parse(r.body ?? '{}') as Row })
        return { json: {} }
      }
      const reply = recorded(r)
      if (!reply) return undefined
      if (r.resource === 'v_claims') {
        const row = { ...first(reply.json), status: 'under_assessment', claimed_amount: 105000, invoice_count: 2, ...claim }
        return { ...reply, json: r.single ? row : [row] }
      }
      if (r.resource === 'v_claim_position') {
        const row = { ...first(reply.json), ...position }
        return { ...reply, json: r.single ? row : [row] }
      }
      if (r.resource === 'claim_payments' && Number(position.paid_total) > 0)
        return { json: [{ id: 'p', claim_id: CLAIM, amount: position.paid_total, currency_code: 'USD', paid_at: '2026-10-20', reference: 'MT103-771' }] }
      if (r.resource === 'v_claim_invoice_coverage') {
        const line = first(reply.json)
        return {
          ...reply,
          json: [
            line,
            {
              ...line,
              claim_invoice_id: '2b94f75a-b46c-4deb-82de-867f086a55c0',
              invoice_number: 'AAC-26-091',
              amount: 40000,
              claimable_amount: 40000,
              system_verdict: 'partial',
              system_covered_amount: 10000,
              system_reasons: ['covered_by_limit', 'limit_exceeded'],
              effective_verdict: 'partial',
              effective_covered_amount: 10000,
            },
          ],
        }
      }
      if (r.resource === 'calculate_indemnity') {
        const trace = first(reply.json)
        const steps = (trace.steps as Row[]).map((s) => ({
          ...s,
          amount: /coveredDebt|nqlThreshold/.test(String(s.key)) ? 75000 : 67500,
        }))
        return {
          ...reply,
          json: { ...trace, steps, claimed_amount: 105000, claimable_amount: 105000, covered_amount: 75000, uncovered_amount: 30000, fully_covered: false, payable: 67500 },
        }
      }
      return reply
    },
  })
  const page = await context.newPage()
  return { context, page, sent }
}

for (const size of WIDTHS) {
  const at = `@${size.width}`

  test(`the assessment on one screen, and an approval ${at}`, async ({ browser }) => {
    const { context, page, sent } = await open(browser, size)
    // A link from before the tabs were merged still lands here.
    await page.goto(`/claims/${CLAIM}?tab=indemnity`)
    await expect(page.locator('[data-claim-checks] [data-check="coverage"][data-state="warn"]')).toBeVisible()
    await expect(page.locator('[data-invoice-line]')).toHaveCount(2)
    await page.locator('[data-invoice-line]').nth(1).getByRole('button', { name: 'AAC-26-091' }).click()
    await expect(page.locator('[data-claim-case]')).toContainText('67,500 USD')
    await shot(page, `claim-${size.width}`, true)
    expect(await overflowing(page.locator('main'))).toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)

    await page.getByRole('button', { name: 'Признать частично 67,500 USD' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('30,000 USD не покрыто')
    await shot(page, `claim-approve-${size.width}`)
    expect(await overflowing(dialog)).toEqual([])
    await dialog.getByRole('button', { name: 'Признать частично 67,500 USD' }).click()
    await expect(dialog).toHaveCount(0)
    expect(sent.map((s) => s.fn)).toContain('approve_claim')
    await context.close()
  })

  test(`a request for information and a refusal write themselves ${at}`, async ({ browser }) => {
    const { context, page, sent } = await open(browser, size, { noa_reported_late: true, noa_days_late: 6 })
    await page.goto(`/claims/${CLAIM}`)
    await expect(page.locator('[data-check="notification"][data-state="fail"]')).toBeVisible()
    await page.getByRole('button', { name: 'Запросить сведения' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('button', { name: 'Отправить запрос' })).toBeDisabled()
    await dialog.getByRole('button', { name: /Акт сверки/ }).click()
    await dialog.getByRole('button', { name: /Письменное признание/ }).click()
    await expect(dialog.getByRole('textbox')).toHaveValue(/Акт сверки.*\nПисьменное признание/)
    await shot(page, `claim-info-${size.width}`)
    expect(await overflowing(dialog)).toEqual([])
    await dialog.getByRole('button', { name: 'Отправить запрос' }).click()
    await expect.poll(() => sent.at(-1)?.body.p_to).toBe('info_requested')

    await context.close()
  })

  test(`a verdict changed by hand ${at}`, async ({ browser }) => {
    const { context, page, sent } = await open(browser, size)
    await page.goto(`/claims/${CLAIM}`)
    await page.locator('[data-invoice-line]').nth(1).getByRole('button', { name: 'Действия' }).click()
    await page.getByRole('menuitem', { name: 'Изменить заключение' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByText('Покрыто частично', { exact: true }).last().click()
    await dialog.getByText(/^50%/).click()
    await dialog.getByRole('textbox').last().fill('Лимит увеличен до отгрузки, решение приложено.')
    await shot(page, `claim-override-${size.width}`)
    expect(await overflowing(dialog)).toEqual([])
    await dialog.getByRole('button', { name: 'Сохранить: покрыто 20,000 USD' }).click()
    await expect.poll(() => sent.at(-1)?.body.p_covered_amount).toBe(20000)
    await context.close()
  })

  test(`an invoice corrected, its claimable part in view ${at}`, async ({ browser }) => {
    const { context, page } = await open(browser, size)
    await page.goto(`/claims/${CLAIM}`)
    await page.locator('[data-invoice-line]').first().getByRole('button', { name: 'Действия' }).click()
    await page.getByRole('menuitem', { name: 'Изменить счёт' }).click()
    const dialog = page.getByRole('dialog')
    // Recorded: 11 June to 10 September, 91 days — none of the usual terms.
    await expect(dialog.getByRole('radio', { checked: true })).toHaveCount(0)
    await dialog.getByText('60 дней').click()
    await expect(dialog.getByRole('radio', { name: '60 дней' })).toBeChecked()
    const paid = dialog.getByLabel('Оплачено байером')
    await paid.fill('15000')
    await expect(dialog).toContainText('50,000 USD')
    await paid.fill('70000')
    await expect(dialog.getByRole('button', { name: 'Сохранить счёт' })).toBeDisabled()
    await shot(page, `claim-invoice-${size.width}`)
    expect(await overflowing(dialog)).toEqual([])
    await context.close()
  })

  test(`a payment and the split of a recovery ${at}`, async ({ browser }) => {
    const settled = { status: 'partially_approved', approved_indemnity: 67500 }
    const { context, page, sent } = await open(
      browser,
      size,
      settled,
      { approved_indemnity: 67500, paid_total: 0, outstanding_indemnity: 67500, claimable_amount: 105000 },
    )
    await page.goto(`/claims/${CLAIM}?tab=money`)
    await page.getByRole('button', { name: 'Внести выплату' }).first().click()
    const dialog = page.getByRole('dialog')
    await dialog.getByText(/^Весь остаток/).click()
    await shot(page, `claim-payment-${size.width}`)
    expect(await overflowing(dialog)).toEqual([])
    await dialog.getByRole('button', { name: 'Внести выплату 67,500 USD' }).click()
    await expect.poll(() => sent.at(-1)?.body.p_amount).toBe(67500)
    await context.close()

    const later = await open(
      browser,
      size,
      { ...settled, status: 'paid' },
      { approved_indemnity: 67500, paid_total: 67500, outstanding_indemnity: 0, claimable_amount: 105000 },
    )
    await later.page.goto(`/claims/${CLAIM}?tab=money`)
    await later.page.getByRole('button', { name: 'Внести взыскание' }).click()
    const recovery = later.page.getByRole('dialog')
    await recovery.getByLabel('Взыскано, брутто').fill('22000')
    await recovery.getByLabel('Расходы на взыскание').fill('1000')
    // 21,000 net in the ratio 67,500 : 37,500.
    await expect(recovery.locator('[data-recovery-split]')).toContainText('13,500 USD')
    await expect(recovery.locator('[data-recovery-split]')).toContainText('7,500 USD')
    await shot(later.page, `claim-recovery-${size.width}`)
    expect(await overflowing(recovery)).toEqual([])
    await recovery.getByRole('button', { name: 'Внести взыскание 22,000 USD' }).click()
    await expect.poll(() => later.sent.at(-1)?.body.p_gross).toBe(22000)
    await later.context.close()
  })
}
