/** The analytics service reads the same files in Python (app/sanctions_lists.py).
 * What this side makes of the samples is written down, and both are held to it:
 * `UPDATE_GOLDEN=1 npx vitest run src/features/sanctions/lists`. */
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

import { parseEu, parseOfacSdn, parseUk, parseUn } from './parse'
import type { ParsedList } from './parse'
import { ALT, EU, SDN, UK, UN } from './samples'

const GOLDEN = fileURLToPath(
  new URL('../../../../../services/analytics/tests/golden/sanctions_lists.json', import.meta.url),
)
const written = (files: string[], { publishedAt, entries }: ParsedList) => ({ files, published_at: publishedAt, entries })

it('the service is held to what the import screen reads', () => {
  const now = {
    ofac_sdn: written([SDN, ALT], parseOfacSdn(SDN, ALT)),
    un: written([UN], parseUn(UN)),
    eu: written([EU], parseEu(EU)),
    uk: written([UK], parseUk(UK)),
  }
  if (process.env.UPDATE_GOLDEN) writeFileSync(GOLDEN, `${JSON.stringify(now, null, 1)}\n`)
  expect(JSON.parse(readFileSync(GOLDEN, 'utf8'))).toEqual(JSON.parse(JSON.stringify(now)))
})
