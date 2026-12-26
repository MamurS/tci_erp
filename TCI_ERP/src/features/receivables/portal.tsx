/** The policyholder's side of a reconciliation statement: the same pages over
 * the portal's own view. */

import { StatementPage } from './StatementPage'
import { StatementPrintPage } from './StatementPrintPage'

export function PortalStatementPage() {
  return <StatementPage client />
}

export function PortalStatementPrintPage() {
  return <StatementPrintPage client />
}
