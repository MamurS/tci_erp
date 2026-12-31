/** Which decision is being taken about a company. The form lives with the
 * PAGE, not with the tab its button is on, so it stays while the tabs change
 * (DecisionHost.tsx); one at a time. */

import { createContext, useContext } from 'react'

export type OpenDecision =
  | { kind: 'rating'; basis: 'manual' | 'engine' }
  | { kind: 'adt' }
  | { kind: 'limit'; policyId?: string }
  /** A form of the page's own (the decision on a limit request). */
  | { kind: 'page' }

export interface DecisionHostValue {
  active: OpenDecision | null
  open: (decision: OpenDecision) => void
  close: () => void
}

export const DecisionHostContext = createContext<DecisionHostValue>({
  active: null,
  open: () => undefined,
  close: () => undefined,
})

export const useDecisionHost = () => useContext(DecisionHostContext)
