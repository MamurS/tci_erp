/**
 * The dashboard of the acting role. Every role has its own: the next thing
 * to do and the figures it answers for over the map of the insured trade
 * (TodayHero), then the work of its desk (RoleBoard). Nothing another
 * department works is shown, and every row leads to where it is worked.
 */

import { useAuth } from '../auth/AuthContext'
import { RoleBoard } from './RoleBoard'
import { TodayHero } from './TodayHero'

export function DashboardPage() {
  const { roles } = useAuth()
  return (
    <div className="flex flex-col gap-6">
      <TodayHero />
      <RoleBoard role={roles[0]} />
    </div>
  )
}
