/** The drafted justification: the dossier's arguments put into words. */

import type { TFunction } from 'i18next'

import type { DossierPoint } from '../limits/dossier'

/** `lead` first, then what speaks against and for the buyer. */
export function reasoning(t: TFunction, lead: string | null, points: readonly DossierPoint[]): string {
  const side = (key: 'against' | 'for') => {
    const said = points.filter((p) => p.side === key).map((p) => t(`limits.dossier.points.${p.key}`, p.params))
    return said.length ? `${t(`limits.dossier.${key}`)}: ${said.join('; ')}.` : null
  }
  return [lead, side('against'), side('for')].filter(Boolean).join('\n')
}
