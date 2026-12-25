import { useTranslation } from 'react-i18next'

import { parseAmount } from '../../components/ui/amount'
import { isBlank, rowProblem } from './packageRows'
import type { PackageRow } from './packageRows'

/** What still keeps the package from being saved, as one sentence. */
export function usePackageGap(rows: readonly PackageRow[]): string | null {
  const { t } = useTranslation()
  const typed = rows.filter((r) => !isBlank(r))
  if (!typed.length) return t('requests.edit.needBuyer')
  const bad = typed.filter((r) => rowProblem(r, rows)).length
  if (!bad) return null
  return typed.some((r) => rowProblem(r, rows) === 'twice')
    ? t('requests.errors.buyerTwice')
    : typed.some((r) => !parseAmount(r.amount))
      ? t('requests.edit.needAmount')
      : t('requests.edit.needName')
}
