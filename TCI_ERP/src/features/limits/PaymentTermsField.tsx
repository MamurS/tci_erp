/** Payment terms in days: the usual terms by a press, any other typed.
 * Terms beyond the policy's maximum are not offered (still typeable: the
 * database is what refuses). */

import { useTranslation } from 'react-i18next'

import { AmountInput, Chips, FieldGroup } from '../../components/ui'

const USUAL_TERMS = [30, 60, 90, 120] as const

export function PaymentTermsField({
  label,
  value,
  onChange,
  max = null,
  hint,
}: {
  label: string
  value: string
  onChange: (next: string) => void
  max?: number | null
  hint?: string
}) {
  const { t } = useTranslation()
  const offered = USUAL_TERMS.filter((n) => max === null || n <= max)
  return (
    <FieldGroup column label={label} hint={hint}>
      <AmountInput
        decimals={0}
        value={value}
        onChange={onChange}
        suffix={t('policies.terms.daysSuffix')}
        aria-label={label}
      />
      {offered.length > 0 && (
        <Chips
          value={value === '' ? null : value}
          label={label}
          options={offered.map((n) => ({ key: String(n), label: String(n) }))}
          onChange={onChange}
        />
      )}
    </FieldGroup>
  )
}
