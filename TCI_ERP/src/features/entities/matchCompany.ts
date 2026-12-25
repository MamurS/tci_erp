/** Finding in our registry the company a buyer's bare name means. Pure: the
 * registry is already loaded, so a whole pasted list is matched at once. An
 * exact match is still offered, never applied without a person's press. */

import { normalize } from '../../components/ui/combobox'
import { nameCore } from '../requests/resolutionSeed'

export interface Candidate {
  id: string
  name: string
  country_code: string
  registration_number: string | null
}

export interface Matches<C extends Candidate> {
  /** The one company with this registration number, or this very name without its legal form. */
  exact: C | null
  /** Up to three whose names share most of the words. */
  near: C[]
}

const digits = (v: string | null | undefined) => (v ?? '').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase()

function words(name: string): string[] {
  return nameCore(name)
    .map((w) => normalize(w).replace(/[^\p{L}\p{N}]/gu, ''))
    // the mark every demo company carries (0096) is not part of its name
    .filter((w) => w && w !== 'demo')
}

export function matchCompany<C extends Candidate>(
  name: string | null | undefined,
  registrationNumber: string | null | undefined,
  registry: readonly C[],
): Matches<C> {
  const reg = digits(registrationNumber)
  if (reg.length >= 5) {
    const held = registry.filter((c) => digits(c.registration_number) === reg)
    if (held.length === 1) return { exact: held[0]!, near: [] }
  }
  const asked = words(name ?? '')
  if (!asked.length) return { exact: null, near: [] }
  const key = asked.join(' ')
  const same: C[] = []
  const scored: { c: C; score: number }[] = []
  for (const c of registry) {
    const have = words(c.name)
    if (have.join(' ') === key) {
      same.push(c)
      continue
    }
    const shared = asked.filter((w) => have.some((h) => h === w || (w.length >= 5 && h.length >= 5 && (h.startsWith(w) || w.startsWith(h)))))
    const score = shared.length / Math.max(asked.length, have.length)
    if (score >= 0.5) scored.push({ c, score })
  }
  scored.sort((a, b) => b.score - a.score || a.c.name.localeCompare(b.c.name))
  const near = scored.slice(0, 3).map((s) => s.c)
  return same.length === 1 ? { exact: same[0]!, near } : { exact: null, near: [...same, ...near].slice(0, 3) }
}
