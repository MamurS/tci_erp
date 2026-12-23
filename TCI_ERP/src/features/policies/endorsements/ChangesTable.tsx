/** What an endorsement changes: the term, what it was, what it becomes. The
 * same on the staff tab, in the portal and on paper. */

import type { TFunction } from 'i18next'

import { ENDORSABLE_TERMS, changeRows, formatTerm } from './model'
import type { EndorsementChanges } from './model'

export function ChangesTable({
  changes,
  currency,
  t,
  locale,
}: {
  changes: EndorsementChanges
  currency: string
  t: TFunction
  locale: string
}) {
  return (
    <dl className="grid text-small" data-endorsement-changes>
      {changeRows(changes).map(({ term, from, to }) => (
        <div
          key={term}
          className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-slate-100 py-2 last:border-b-0"
        >
          <dt className="min-w-0 text-slate-600">{t(ENDORSABLE_TERMS[term].label)}</dt>
          <dd className="ml-auto text-right tabular-nums">
            <span className="text-slate-500">
              <span className="sr-only">{t('policies.endorsements.was')} </span>
              {formatTerm(term, from, currency, locale, t)}
            </span>
            <span aria-hidden className="mx-2 text-slate-500">
              →
            </span>
            <span className="font-semibold text-slate-900">
              <span className="sr-only">{t('policies.endorsements.becomes')} </span>
              {formatTerm(term, to, currency, locale, t)}
            </span>
          </dd>
        </div>
      ))}
    </dl>
  )
}
