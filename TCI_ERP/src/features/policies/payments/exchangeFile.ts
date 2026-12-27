/**
 * The bank-client exchange file made for 1C (`1CClientBankExchange`, usually
 * kl_to_1c.txt): the statement most banks of the region export. The standard
 * names every field, so nothing has to be mapped. Pure.
 *
 * Specification: v8.1c.ru, «Стандарт обмена с системами Клиент банка» 1.03.
 * Two things it leaves open are settled here and tested:
 *   * whose money it is — a payment is incoming when one of the statement's
 *     own accounts receives it and none of them pays it;
 *   * the currency — the standard names none, but the account does: digits
 *     6 to 8 of a 20-digit account are its currency (000 = UZS at Uzbek
 *     banks, 810 = RUB at Russian ones). Unknown ⇒ the person chooses.
 */

import { MAX_TEXT, normalizeCurrency, parseAmount, parseDate } from './bankStatement'
import type { RowError, StatementParse } from './bankStatement'

const MARK = '1CClientBankExchange'

export interface ExchangeFile {
  accounts: string[]
  from: string | null
  to: string | null
  /** null: the accounts do not say. */
  currency: string | null
  documents: ExchangeDocument[]
}

interface ExchangeDocument {
  /** The line of the file the payment starts on. */
  line_no: number
  fields: Record<string, string>
}

/** The file's characters: UTF-8, Windows-1251 or DOS (866), told apart by
 * which of them reads the standard's own Russian words. */
export function decodeExchange(data: ArrayBuffer): string | null {
  const bytes = new Uint8Array(data)
  const head = new TextDecoder('windows-1251').decode(bytes.subarray(0, 64))
  if (!head.includes(MARK)) return null
  for (const encoding of ['utf-8', 'windows-1251', 'ibm866']) {
    const text = new TextDecoder(encoding).decode(bytes)
    if (/^\s*(ВерсияФормата|РасчСчет|СекцияДокумент|КонецФайла)/m.test(text)) return text
  }
  return null
}

const ACCOUNT_CURRENCY: Record<string, string> = { '000': 'UZS', '810': 'RUB', '156': 'CNY', '398': 'KZT', '826': 'GBP', '756': 'CHF' }

export function accountCurrency(account: string): string | null {
  if (!/^\d{20}$/.test(account)) return null
  const code = account.slice(5, 8)
  return ACCOUNT_CURRENCY[code] ?? normalizeCurrency(code)
}

/** null when the text is not an exchange file. */
export function readExchange(text: string): ExchangeFile | null {
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/)
  if (!lines[0]?.trim().startsWith(MARK)) return null
  const accounts = new Set<string>()
  const header: Record<string, string> = {}
  const documents: ExchangeDocument[] = []
  let current: ExchangeDocument | null = null
  let inAccount = false
  lines.forEach((raw, i) => {
    const line = raw.trim()
    if (line.startsWith('СекцияДокумент')) current = { line_no: i + 1, fields: {} }
    else if (line === 'КонецДокумента') {
      if (current) documents.push(current)
      current = null
    } else if (line === 'СекцияРасчСчет') inAccount = true
    else if (line === 'КонецРасчСчет') inAccount = false
    else {
      const at = line.indexOf('=')
      if (at < 1) return
      const key = line.slice(0, at).trim()
      const value = line.slice(at + 1).trim()
      if (current) current.fields[key] = value
      else if (key === 'РасчСчет') accounts.add(value)
      else if (!inAccount) header[key] = value
    }
  })
  // A file cut off before «КонецДокумента» still shows its last payment.
  if (current) documents.push(current)
  accounts.delete('')
  const currencies = new Set([...accounts].map(accountCurrency))
  return {
    accounts: [...accounts],
    from: parseDate(header.ДатаНачала ?? '', 'DD.MM.YYYY'),
    to: parseDate(header.ДатаКонца ?? '', 'DD.MM.YYYY'),
    currency: currencies.size === 1 ? [...currencies][0]! : null,
    documents,
  }
}

/** Amounts carry no thousands separator here, so a point or a comma is
 * always the decimal one («1250.500» is not one million). */
function amountOf(raw: string): number | null {
  const plain = raw.replace(/\s/g, '').replace(',', '.')
  return /^\d+(\.\d+)?$/.test(plain) ? parseAmount(Number(plain)) : parseAmount(raw)
}

/** One field, or its numbered parts («НазначениеПлатежа1» … «6») joined. */
function joined(fields: Record<string, string>, key: string): string {
  if (fields[key]) return fields[key]
  return [1, 2, 3, 4, 5, 6].map((n) => fields[`${key}${n}`] ?? '').filter(Boolean).join(' ')
}

const text = (value: string): string | null => value.replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT) || null

/** The incoming payments, in the shape every statement is imported in.
 * `currency` is for the payments whose account does not name one. */
export function exchangePayments(file: ExchangeFile, currency: string | null): StatementParse {
  const own = new Set(file.accounts)
  const out: StatementParse = { lines: [], debits: 0, skipped: 0, errors: [] }
  for (const { line_no, fields: f } of file.documents) {
    const payerAccount = f.ПлательщикСчет || f.ПлательщикРасчСчет || ''
    const payeeAccount = f.ПолучательСчет || f.ПолучательРасчСчет || ''
    const paid = own.has(payerAccount) || (!own.has(payeeAccount) && !!f.ДатаСписано)
    const received = own.has(payeeAccount) || (!own.has(payerAccount) && !!f.ДатаПоступило)
    // Paid by us, or moved between our own accounts.
    if (paid) {
      out.debits++
      continue
    }
    // A document of the period that has not reached the account.
    if (!received) {
      out.skipped++
      continue
    }
    const fail = (reason: RowError['reason'], value?: string) => out.errors.push({ line_no, reason, value: value || null })
    const day = f.ДатаПоступило || f.Дата
    const date = parseDate(day ?? '', 'DD.MM.YYYY')
    const amount = amountOf(f.Сумма ?? '')
    const ccy = accountCurrency(payeeAccount) ?? currency
    if (!date) fail(day ? 'dateInvalid' : 'dateMissing', day)
    else if (amount === null) fail(f.Сумма ? 'amountInvalid' : 'amountMissing', f.Сумма)
    else if (amount <= 0) fail('amountZero', f.Сумма)
    else if (!ccy) fail('currencyMissing')
    else
      out.lines.push({
        line_no,
        value_date: date,
        amount,
        currency: ccy,
        purpose: text(joined(f, 'НазначениеПлатежа')),
        reference: text(f.Номер ?? ''),
        // «ИНН 301234567 ООО «Пример»»: the number has its own field.
        payer: text((f.Плательщик1 || f.Плательщик || '').replace(/^ИНН\s*\d+\s*/i, '')),
        payer_tax_id: text(f.ПлательщикИНН || (/^ИНН\s*(\d+)/i.exec(f.Плательщик ?? '')?.[1] ?? '')),
        payer_account: text(payerAccount),
      })
  }
  return out
}
