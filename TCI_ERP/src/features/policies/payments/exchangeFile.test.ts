import { describe, expect, it } from 'vitest'

import { accountCurrency, decodeExchange, exchangePayments, readExchange } from './exchangeFile'

const OWN = '20208000900000000001'
const FILE = `1CClientBankExchange
ВерсияФормата=1.02
Кодировка=Windows
ДатаНачала=01.12.2026
ДатаКонца=31.12.2026
РасчСчет=${OWN}
СекцияРасчСчет
ДатаНачала=01.12.2026
РасчСчет=${OWN}
НачальныйОстаток=1000.00
КонецРасчСчет
СекцияДокумент=Платежное поручение
Номер=15
Дата=09.12.2026
Сумма=1250.50
ПлательщикСчет=20208000100000000077
Плательщик=ИНН 301234567 ООО "Пример = Плюс"
ПлательщикИНН=301234567
ПолучательСчет=${OWN}
ДатаПоступило=10.12.2026
НазначениеПлатежа1=Страховая премия
НазначениеПлатежа2=по полису TCI-2026-0001
КонецДокумента
СекцияДокумент=Платежное поручение
Номер=16
Дата=11.12.2026
Сумма=500
ПлательщикСчет=${OWN}
ДатаСписано=11.12.2026
ПолучательСчет=20208000100000000077
КонецДокумента
СекцияДокумент=Мемориальный ордер
Номер=17
Дата=32.12.2026
Сумма=70
ПолучательСчет=${OWN}
КонецДокумента
СекцияДокумент=Платежное поручение
Номер=18
Дата=12.12.2026
Сумма=80
ПлательщикСчет=20208000100000000077
ПолучательСчет=20208000100000000078
КонецДокумента
КонецФайла
`

/** Encode Russian text in a one-byte code page through its decoder. */
function encode(text: string, encoding: string): ArrayBuffer {
  const all = new TextDecoder(encoding).decode(Uint8Array.from({ length: 256 }, (_, i) => i))
  return Uint8Array.from(text, (ch) => all.indexOf(ch)).buffer
}

describe('the bank-client file made for 1C', () => {
  it('is read in every encoding a bank writes', () => {
    for (const encoding of ['windows-1251', 'ibm866']) expect(decodeExchange(encode(FILE, encoding))).toBe(FILE)
    expect(decodeExchange(new TextEncoder().encode(FILE).buffer as ArrayBuffer)).toBe(FILE)
    expect(decodeExchange(encode('Дата;Сумма\n01.12.2026;5', 'windows-1251'))).toBeNull()
  })

  it('keeps the incoming payments with who paid', () => {
    const file = readExchange(FILE)!
    expect(file).toMatchObject({ accounts: [OWN], from: '2026-12-01', to: '2026-12-31', currency: 'UZS' })
    const parsed = exchangePayments(file, null)
    expect(parsed.lines).toEqual([
      {
        line_no: 12,
        value_date: '2026-12-10',
        amount: 1250.5,
        currency: 'UZS',
        purpose: 'Страховая премия по полису TCI-2026-0001',
        reference: '15',
        payer: 'ООО "Пример = Плюс"',
        payer_tax_id: '301234567',
        payer_account: '20208000100000000077',
      },
    ])
    expect(parsed.debits).toBe(1)
    expect(parsed.skipped).toBe(1)
    expect(parsed.errors).toEqual([{ line_no: 32, reason: 'dateInvalid', value: '32.12.2026' }])
  })

  it('takes the currency from the account, or asks', () => {
    expect(accountCurrency(OWN)).toBe('UZS')
    expect(accountCurrency('20208840900000000001')).toBe('USD')
    expect(accountCurrency('40702810000000000001')).toBe('RUB')
    expect(accountCurrency('12345')).toBeNull()
    const file = readExchange(FILE.split(OWN).join('12345'))!
    expect(file.currency).toBeNull()
    expect(exchangePayments(file, null).errors.map((e) => e.reason)).toContain('currencyMissing')
    expect(exchangePayments(file, 'USD').lines[0]?.currency).toBe('USD')
  })

  it('counts a move between own accounts as outgoing, never as premium', () => {
    const second = '20208840900000000002'
    const file = readExchange(FILE.replace(`РасчСчет=${OWN}\n`, `РасчСчет=${OWN}\nРасчСчет=${second}\n`).replace('20208000100000000077\nПлательщик=', `${second}\nПлательщик=`))!
    expect(exchangePayments(file, null).lines).toHaveLength(0)
  })

  it('is not taken for a table', () => expect(readExchange('Дата;Сумма')).toBeNull())
})
