import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

import en from '../../i18n/locales/en.json'
import ru from '../../i18n/locales/ru.json'
import uz from '../../i18n/locales/uz.json'
import { buildLetterTexts } from './letterTexts'

const FILE = resolve(process.cwd(), '../services/analytics/app/mail_texts.json')

describe('the texts of the letters', () => {
  it('are the portal’s own words (UPDATE_MAIL_TEXTS=1 rewrites the service’s copy)', () => {
    const built = `${JSON.stringify(buildLetterTexts({ ru, en, uz }), null, 1)}\n`
    if (process.env.UPDATE_MAIL_TEXTS) writeFileSync(FILE, built)
    expect(readFileSync(FILE, 'utf8')).toBe(built)
  })
})
