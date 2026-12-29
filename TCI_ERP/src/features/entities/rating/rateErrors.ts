/** What the service answers when a rating could not be calculated (0152;
 * services/analytics app/rate.py). Pure. */

import { ProvisioningError, ProvisioningUnavailableError } from '../../../lib/provisioning'

export const RATE_REFUSALS: Readonly<Record<string, string>> = {
  rating_not_allowed: 'rating.errors.notAllowed',
  rating_rate_missing: 'rating.errors.rateMissing',
  rating_inputs_changed: 'rating.errors.inputsChanged',
  rating_statement_unknown: 'rating.errors.statementUnknown',
  no_session: 'rating.errors.noSession',
  database_unavailable: 'rating.serviceUnavailable',
}

export function rateErrorKey(error: unknown): string {
  if (error instanceof ProvisioningUnavailableError) return 'rating.serviceUnavailable'
  if (error instanceof ProvisioningError) return RATE_REFUSALS[error.code] ?? 'rating.errors.unknown'
  return 'rating.errors.unknown'
}
