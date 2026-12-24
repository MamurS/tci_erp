/**
 * The dashboard of the acting role. Every role has its own: the figures it
 * answers for on the navy band (RoleKpis), then the work of its desk — its
 * queue, its Agenda, and what it has to keep an eye on (RoleBoard). Nothing
 * another department works is shown, and every row leads to where it is
 * worked.
 */

import { useTranslation } from 'react-i18next'

import { useAuth } from '../auth/AuthContext'
import { HeroBand } from '../components/ui'
import { DemoModeChip } from '../features/demo'
import { formatLongDate } from '../lib/format'
import { isStaff } from '../lib/roles'
import { dayPart } from './dashboard'
import { RoleBoard } from './RoleBoard'
import { RoleKpis } from './RoleKpis'

export function DashboardPage() {
  const { t, i18n } = useTranslation()
  const { roles } = useAuth()
  const now = new Date()
  return (
    <div className="flex flex-col gap-6 [&>[data-hero]]:mb-0">
      <HeroBand
        eyebrow={formatLongDate(now, i18n.language)}
        title={t(`dashboard.greeting.${dayPart(now)}`)}
        subtitle={roles.length ? roles.map((r) => t(`roles.${r}`)).join(' · ') : t('roles.unassigned')}
        actions={isStaff(roles) ? <DemoModeChip /> : undefined}
      >
        <RoleKpis role={roles[0]} />
      </HeroBand>
      <RoleBoard role={roles[0]} />
    </div>
  )
}
