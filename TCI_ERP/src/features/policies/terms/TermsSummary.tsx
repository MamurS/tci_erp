/** The terms to read, grouped as the form groups them: a policy's, or a
 * submission's while some are still open («—»). */

import { useTranslation } from 'react-i18next'

import { EM_DASH, formatAmount } from '../../../lib/format'
import { formatTerm } from '../endorsements/model'
import { TERM_FIELDS, TERM_NUMBER_KEYS, TERM_SECTIONS } from './model'
import type { TermsRow } from './model'

export function TermsSummary({ terms, basics = false }: { terms: TermsRow; /** Structure and currency too: a submission has no header to carry them. */ basics?: boolean }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.language
  const ccy = terms.currency_code ?? ''

  // One basis is stated (the form saves the other as NULL); terms that still
  // carry both from before show both, rather than hide a term.
  const liability =
    [
      terms.max_liability_amount !== null ? `${formatAmount(Number(terms.max_liability_amount), locale)} ${ccy}`.trim() : null,
      terms.max_liability_premium_multiple !== null
        ? t('policies.terms.premiumMultiple', { value: formatAmount(Number(terms.max_liability_premium_multiple), locale, 1) })
        : null,
    ]
      .filter(Boolean)
      .join(' / ') || EM_DASH

  const groups = TERM_SECTIONS.map((section) => ({
    section,
    rows: [
      ...(section === 'operation' && basics
        ? [
            { label: t('policies.fields.productStructure'), value: terms.product_structure ? t(`policies.structures.${terms.product_structure}`) : EM_DASH },
            { label: t('policies.fields.currency'), value: ccy || EM_DASH },
          ]
        : []),
      ...TERM_NUMBER_KEYS.filter((k) => TERM_FIELDS[k].section === section).map((k) => ({
        label: t(TERM_FIELDS[k].label),
        value: formatTerm(k, terms[k], ccy, locale, t).trim(),
      })),
      ...(section === 'cover' ? [{ label: t('policies.terms.maxLiability'), value: liability }] : []),
      ...(section === 'operation'
        ? [
            {
              label: t('policies.terms.declarationFrequency'),
              value: terms.declaration_frequency ? t(`policies.frequencies.${terms.declaration_frequency}`) : EM_DASH,
            },
          ]
        : []),
    ],
  }))
  const column = (sections: readonly string[]) => (
    <div className="flex min-w-0 flex-col gap-5">
      {groups
        .filter((g) => sections.includes(g.section))
        .map((group) => (
          <div key={group.section}>
            <h3 className="mb-2 text-caption font-semibold tracking-wide text-slate-500 uppercase">
              {t(`policies.termGroups.${group.section}`)}
            </h3>
            <dl className="flex flex-col text-small">
              {group.rows.map((row) => (
                // A long label wraps in its own column; the value stays on one
                // line at the right, never pushed under the label.
                <div
                  key={row.label}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 border-b border-slate-100 py-2 last:border-b-0"
                >
                  <dt className="text-slate-500">{row.label}</dt>
                  <dd className="text-right font-medium whitespace-nowrap text-slate-800 tabular-nums">{row.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
    </div>
  )
  // Two columns of about the same height: cover and premium beside operation.
  return (
    <div className="grid gap-x-10 gap-y-5 md:grid-cols-2">
      {column(['cover', 'premium'])}
      {column(['operation'])}
    </div>
  )
}
