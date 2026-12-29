/** The finance director: the payments waiting for the two directors' word. */

import type { Tour } from '../types'
import { STAFF_CLOSING, STAFF_OPENING, own, welcome } from './shared'

const K = 'financeDirector'

export const FINANCE_DIRECTOR_TOUR: Tour = {
  id: 'finance_director',
  steps: [
    welcome(K),
    ...STAFF_OPENING,
    own(K, 'permits', 'permits-list', { route: '/permits', needsData: true }),
    own(K, 'claims', 'claims-queue', { route: '/claims', needsData: true }),
    ...STAFF_CLOSING,
  ],
}
