/** A list of buyers pasted by the policyholder, checked row by row before
 * anything is sent. Pure. */

import { normalizeSearch } from '../../lib/pageSearch'
import type { PastedBuyer } from '../requests/packageRows'
import type { EntitySearchHit } from './types'

/** limits: a company we do not hold is identified by us; declaration: it must be one we hold. */
export type ListKind = 'limits' | 'declaration'

/** The bounds of 0128. */
export const MAX_ROWS: Record<ListKind, number> = { limits: 200, declaration: 1000 }

export type RowState = 'ready' | 'identify' | 'amount' | 'twice' | 'open' | 'unknown'

export interface CheckedRow extends PastedBuyer {
  company: EntitySearchHit | null
  state: RowState
}

export const willBeSent = (r: CheckedRow): boolean => r.state === 'ready' || r.state === 'identify'

export function checkRows(
  kind: ListKind,
  rows: readonly PastedBuyer[],
  matches: ReadonlyMap<number, EntitySearchHit>,
  /** Buyers that already have an open request on this policy: ids and typed names. */
  open: { ids: ReadonlySet<string>; names: ReadonlySet<string> },
): CheckedRow[] {
  const seen = new Set<string>()
  return rows.map((row, i) => {
    const company = matches.get(i) ?? null
    const name = normalizeSearch(row.name)
    const key = company?.id ?? name
    const twice = seen.has(key)
    seen.add(key)
    const state: RowState =
      !company && kind === 'declaration'
        ? 'unknown'
        : twice
          ? 'twice'
          : kind === 'limits' && (company ? open.ids.has(company.id) : open.names.has(name))
            ? 'open'
            : row.amount === null
              ? 'amount'
              : company
                ? 'ready'
                : 'identify'
    return { ...row, company, state }
  })
}
