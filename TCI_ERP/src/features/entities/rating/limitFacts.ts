/**
 * What we know of a buyer beyond its figures, sent with a limit calculation
 * (credit_engine limits.py, LimitFacts) and read by the buyer dossier. Pure.
 */

import type { LimitFacts } from '../../../lib/analytics'
import type { BeneficialOwner } from '../../sanctions/api'

/** Legal forms that exist only in free zones. */
const FREE_ZONE_FORMS = /^(FZE|FZCO|FZC|FZ-?LLC|DMCC)$/
const FREE_ZONE_NAME = /\b(FZE|FZCO|FZC|FZ-?LLC|DMCC)\b/i
const FREE_ZONE_ADDRESS = /free\s*(trade\s*|economic\s*)?zone|freezone|свободн\S*\s+(экономическ\S*\s+)?зон|\bСЭЗ\b|erkin\s+iqtisodiy/i

export interface ZoneFields {
  name: string
  legal_form?: string | null
  address?: string | null
}

/** Registered in a free zone, by the legal form, the name or the address. */
export function isFreeZone(e: ZoneFields): boolean {
  const form = (e.legal_form ?? '').toUpperCase().replace(/[.\s]/g, '')
  return FREE_ZONE_FORMS.test(form) || FREE_ZONE_NAME.test(e.name) || FREE_ZONE_ADDRESS.test(e.address ?? '')
}

/** A director is not an owner. */
export function ownersKnown(owners: readonly Pick<BeneficialOwner, 'role' | 'ended_at'>[] | undefined): boolean {
  return (owners ?? []).some((o) => !o.ended_at && o.role !== 'director')
}

export function limitFacts(
  entity: ZoneFields,
  audited: boolean,
  owners: readonly Pick<BeneficialOwner, 'role' | 'ended_at'>[] | undefined,
): LimitFacts {
  return { audited, free_zone: isFreeZone(entity), owners_known: ownersKnown(owners) }
}

/** The first engine whose limit rests on what the buyer owes and can lose;
 * earlier ones took a share of its receivables and must be recalculated. */
export const LIMIT_METHOD_SINCE = '0.5.0'

export function limitMethodOutdated(engineVersion: string | null | undefined): boolean {
  const parts = (v: string) => v.split('.').map((p) => Number.parseInt(p, 10) || 0)
  if (!engineVersion || !/^\d/.test(engineVersion)) return false
  const [a, b] = [parts(engineVersion), parts(LIMIT_METHOD_SINCE)]
  for (let i = 0; i < 3; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) < (b[i] ?? 0)
  return false
}
