/** Admin section (Phase 3b): users & their department roles, and the 2D
 * underwriting authority matrix per user — with the auto-decision (ADT)
 * switch above it (0061). Admin-only by route guard AND
 * by RLS. */

import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import { LinkButton, PageHeader, Segmented, Tabs } from '../../components/ui'
import { AuthoritiesTab } from './AuthoritiesTab'
import { AutoDecisionSettingsCard } from './AutoDecisionSettingsCard'
import { LimitDeadlineCard } from './LimitDeadlineCard'
import { RatingWeightsCard } from './RatingWeightsCard'
import { TierThresholdsCard } from '../tiers'
import { AuthorityLevelsCard } from './AuthorityLevelsCard'
import { RiskTab } from './risk/RiskTab'
import { AccessTab } from '../access/AccessTab'
import { SecurityTab } from './SecurityTab'
import { RoleGroupingCard } from './RoleGroupingCard'
import { UsersRolesTab } from './UsersRolesTab'
import { useAdminUsers } from './api'
import { DemoDataTab } from '../demo'
import { ReserveAssumptionsCard } from '../reserves/AssumptionsCard'
import { RatesTab } from '../rates/RatesTab'
import { ClientEmailsTab } from '../clientEmails/ClientEmailsTab'
import { TariffAssumptionsCard } from '../tariff/AssumptionsCard'

type TabKey = 'users' | 'authorities' | 'risk' | 'rates' | 'tiers' | 'tariff' | 'reserves' | 'emails' | 'security' | 'access' | 'demo'

export function AdminPage() {
  const { t } = useTranslation()
  const [searchParams, setSearchParams] = useSearchParams()
  const [selectedUserId, setSelectedUserId] = useState('')
  const { data: users } = useAdminUsers()

  const requested = searchParams.get('tab')
  const activeTab: TabKey =
    requested === 'authorities' ||
    requested === 'risk' ||
    requested === 'rates' ||
    requested === 'tiers' ||
    requested === 'tariff' ||
    requested === 'reserves' ||
    requested === 'emails' ||
    requested === 'security' ||
    requested === 'access' ||
    requested === 'demo'
      ? requested
      : 'users'
  const selectedUser = users?.find((u) => u.user_id === selectedUserId) ?? null

  return (
    <div>
      <PageHeader
        title={t('nav.admin')}
        subtitle={t('admin.subtitle')}
        actions={
          <LinkButton variant="secondary" to="/admin/tokens">
            {t('tokens.title')}
          </LinkButton>
        }
      />

      <div data-tour="admin-tabs">
        <Tabs
          tabs={[
            { key: 'users', label: t('admin.tabs.users') },
            { key: 'authorities', label: t('admin.tabs.authorities') },
            { key: 'risk', label: t('admin.tabs.risk') },
            { key: 'rates', label: t('rates.title') },
            { key: 'tiers', label: t('admin.tabs.tiers') },
            { key: 'tariff', label: t('tariff.tab') },
            { key: 'reserves', label: t('nav.reserves') },
            { key: 'emails', label: t('clientEmails.title') },
            { key: 'security', label: t('admin.tabs.security') },
            { key: 'demo', label: t('admin.tabs.demo') },
          ]}
          active={activeTab === 'access' ? 'security' : activeTab}
          onChange={(key) => setSearchParams({ tab: key }, { replace: true })}
        />
      </div>

      {/* One anchor per tab, so a tour step knows the tab it opened has rendered. */}
      <div className="mt-5" data-tour={`admin-${activeTab}`}>
        {activeTab === 'users' && (
          <div className="flex flex-col gap-5">
            {/* Which underwriting jobs are one (0122). */}
            <RoleGroupingCard />
            <UsersRolesTab
              selectedUserId={selectedUserId}
              onSelectUser={(id) => {
                setSelectedUserId(id)
                setSearchParams({ tab: 'authorities' }, { replace: true })
              }}
            />
          </div>
        )}
        {activeTab === 'rates' && <RatesTab />}
        {activeTab === 'authorities' && (
          <div className="flex flex-col gap-5">
            {/* Auto decisions (0061) are bounded by the same authority: an
                ADT is never set above its setter's band authority. */}
            <AutoDecisionSettingsCard />
            {/* Working days for a limit decision, and the calendar (0105). */}
            <LimitDeadlineCard />
            {/* The rating scorecard's default pillar weights (0079). */}
            <RatingWeightsCard />
            {/* Ranks 1–5 and the committee (0071). */}
            <AuthorityLevelsCard />
            <AuthoritiesTab user={selectedUser} />
          </div>
        )}
        {/* OECD list, sanctions, cover matrix, risk settings (0085). */}
        {activeTab === 'risk' && <RiskTab />}
        {/* Policyholder tier thresholds (0094). */}
        {activeTab === 'tiers' && <TierThresholdsCard />}
        {/* What the recommended rate assumes (0120). */}
        {activeTab === 'tariff' && <TariffAssumptionsCard />}
        {/* What the reserves assume (0117). */}
        {activeTab === 'reserves' && <ReserveAssumptionsCard />}
        {/* The portal's notices by e-mail (0130). */}
        {activeTab === 'emails' && <ClientEmailsTab />}
        {/* Two halves of one subject: signing in, and what was opened,
            printed and exported afterwards (0145). */}
        {(activeTab === 'security' || activeTab === 'access') && (
          <div className="flex flex-col items-start gap-5">
            <Segmented
              ariaLabel={t('admin.tabs.security')}
              value={activeTab}
              options={[
                { key: 'security', label: t('accessLog.signIns') },
                { key: 'access', label: t('accessLog.title') },
              ]}
              onChange={(key) => setSearchParams({ tab: key }, { replace: true })}
            />
            <div className="w-full">{activeTab === 'security' ? <SecurityTab /> : <AccessTab />}</div>
          </div>
        )}
        {/* Demo data: load, check, unload (0096–0097). */}
        {activeTab === 'demo' && <DemoDataTab />}
      </div>
    </div>
  )
}
