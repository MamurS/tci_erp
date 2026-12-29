import { Suspense } from 'react'
import { useUiBadgeInkSync, useUiEyeCareSync, useUiScaleSync, useUiTextScaleSync, useUiThemeSync } from './features/account/uiScaleApi'
import { useAccessLog } from './features/access/useAccessLog'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { ProtectedRoute } from './auth/ProtectedRoute'
import { RequirePasswordChange } from './auth/RequirePasswordChange'
import { RequireMfa } from './auth/RequireMfa'
import { RoleGuard } from './auth/RoleGuard'
import { AppShell } from './components/layout/AppShell'
import { LoginPage } from './pages/LoginPage'
import { MfaVerifyPage } from './pages/MfaVerifyPage'
import { NoAccessPage } from './pages/NoAccessPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { PortalRedirect } from './auth/PortalRedirect'
import { ErrorBoundary, LoadingScreen } from './components/ui'
import { lazyPage } from './lib/lazyPage'
import { legacyRedirect } from './features/entities/redirects'
import { LEGACY_POLICY_VIEW_PATHS } from './features/policies/views'
import { LEGACY_LIMIT_VIEW_PATHS } from './features/limits/workbench/views'

// Every page is its own chunk, fetched when first visited: the sign-in
// screen does not download the claims module, and a policyholder in the
// portal never downloads the staff app. The shells keep their frame on
// screen while a page loads (Suspense inside AppShell / PortalShell).
const DashboardPage = lazyPage(() => import('./pages/DashboardPage'), 'DashboardPage')
const entities = () => import('./features/entities')
const EntitiesPage = lazyPage(entities, 'EntitiesPage')
const EntityDetailPage = lazyPage(entities, 'EntityDetailPage')
const StatementFormPage = lazyPage(entities, 'StatementFormPage')
const ReportPage = lazyPage(() => import('./features/entities/report/ReportPage'), 'ReportPage')
const limits = () => import('./features/limits')
const LimitsSection = lazyPage(limits, 'LimitsSection')
const RatingsSection = lazyPage(() => import('./features/ratings'), 'RatingsSection')
const dataDesk = () => import('./features/data')
const DataSection = lazyPage(dataDesk, 'DataSection')
const DataRequestPage = lazyPage(dataDesk, 'RequestPage')
const sectorsDesk = () => import('./features/sectors')
const SectorsSection = lazyPage(sectorsDesk, 'SectorsSection')
const SectorPage = lazyPage(sectorsDesk, 'SectorPage')
const SanctionsSection = lazyPage(() => import('./features/sanctions'), 'SanctionsSection')
const LimitRequestPage = lazyPage(limits, 'LimitRequestPage')
const requests = () => import('./features/requests')
const RequestsPage = lazyPage(requests, 'RequestsPage')
const RequestDetailPage = lazyPage(requests, 'RequestDetailPage')
const policies = () => import('./features/policies')
const PoliciesSection = lazyPage(policies, 'PoliciesSection')
const PolicyDetailPage = lazyPage(policies, 'PolicyDetailPage')
const PolicyFormPage = lazyPage(policies, 'PolicyFormPage')
const EndorsementPrintPage = lazyPage(policies, 'EndorsementPrintPage')
const declarations = () => import('./features/declarations')
const DeclarationsPage = lazyPage(declarations, 'DeclarationsPage')
const DeclarationDetailPage = lazyPage(declarations, 'DeclarationDetailPage')
const overdue = () => import('./features/overdue')
const OverduesPage = lazyPage(overdue, 'OverduesPage')
const OverdueDetailPage = lazyPage(overdue, 'OverdueDetailPage')
const claims = () => import('./features/claims')
const ClaimsHub = lazyPage(claims, 'ClaimsHub')
const CollectionPage = lazyPage(() => import('./features/collection'), 'CollectionPage')
const ClaimDetailPage = lazyPage(claims, 'ClaimDetailPage')
const PermitsPage = lazyPage(() => import('./features/permits'), 'PermitsPage')
const reinsurance = () => import('./features/reinsurance')
const ReinsuranceSection = lazyPage(reinsurance, 'ReinsuranceSection')
const TreatyPage = lazyPage(reinsurance, 'TreatyPage')
const ReinsuranceAccountPage = lazyPage(reinsurance, 'AccountPage')
const ReinsuranceAccountPrintPage = lazyPage(reinsurance, 'AccountPrintPage')
const receivables = () => import('./features/receivables')
const PremiumSection = lazyPage(receivables, 'PremiumSection')
const PremiumStatementPage = lazyPage(receivables, 'StatementPage')
const PremiumStatementPrintPage = lazyPage(receivables, 'StatementPrintPage')
const PortalStatementPage = lazyPage(receivables, 'PortalStatementPage')
const PortalStatementPrintPage = lazyPage(receivables, 'PortalStatementPrintPage')
const reserves = () => import('./features/reserves')
const ReservesSection = lazyPage(reserves, 'ReservesSection')
const ValuationPage = lazyPage(reserves, 'ValuationPage')
const contractDrafts = () => import('./features/contracts')
const ContractViewPage = lazyPage(contractDrafts, 'ContractViewPage')
const ContractEditPage = lazyPage(contractDrafts, 'ContractEditPage')
const ContractComparePage = lazyPage(contractDrafts, 'ContractComparePage')
const ContractPrintPage = lazyPage(contractDrafts, 'ContractPrintPage')
const PortalContractsPage = lazyPage(() => import('./features/contracts/portal'), 'PortalContractsPage')
const offers = () => import('./features/offers')
const OfferPage = lazyPage(offers, 'OfferPage')
const OfferPrintPage = lazyPage(offers, 'OfferPrintPage')
const PortalOfferPrintPage = lazyPage(offers, 'PortalOfferPrintPage')
const PortalOffersPage = lazyPage(offers, 'PortalOffersPage')
const PortalOfferPage = lazyPage(offers, 'PortalOfferPage')
const AdminPage = lazyPage(() => import('./features/admin'), 'AdminPage')
const TokensPage = lazyPage(() => import('./features/admin'), 'TokensPage')
const AgendaPage = lazyPage(() => import('./features/agenda'), 'AgendaPage')
const help = () => import('./features/help')
const HelpPage = lazyPage(help, 'HelpPage')
const PortalHelpPage = lazyPage(help, 'PortalHelpPage')
const account = () => import('./features/account')
const AccountPage = lazyPage(account, 'AccountPage')
const ChangePasswordPage = lazyPage(account, 'ChangePasswordPage')
const portal = () => import('./features/portal')
const PortalShell = lazyPage(portal, 'PortalShell')
const PortalHomePage = lazyPage(portal, 'PortalHomePage')
const PortalPoliciesPage = lazyPage(portal, 'PortalPoliciesPage')
const PortalDebtPage = lazyPage(portal, 'PortalDebtPage')
const PortalLimitsPage = lazyPage(portal, 'PortalLimitsPage')
const PortalDeclarationsPage = lazyPage(portal, 'PortalDeclarationsPage')
const PortalPremiumPage = lazyPage(portal, 'PortalPremiumPage')
const PortalOverduesPage = lazyPage(portal, 'PortalOverduesPage')
const PortalClaimsPage = lazyPage(portal, 'PortalClaimsPage')
const PortalSubmissionsPage = lazyPage(portal, 'PortalSubmissionsPage')
const PortalNoticesPage = lazyPage(() => import('./features/notices/PortalNoticesPage'), 'PortalNoticesPage')
const PortalAccountPage = lazyPage(portal, 'PortalAccountPage')

/** Old /buyers and /policyholders bookmarks land on /entities (query kept). */
function LegacyRedirect() {
  const location = useLocation()
  const target = legacyRedirect(location.pathname)
  return <Navigate to={target ? target + location.search : '/entities'} replace />
}

export default function App() {
  const { pathname } = useLocation()
  // The person's interface text size, once signed in (0076).
  useUiScaleSync()
  useUiTextScaleSync()
  useUiThemeSync()
  useUiBadgeInkSync()
  useUiEyeCareSync()
  // What was opened and printed (0145).
  useAccessLog()
  return (
    <ErrorBoundary page resetKey={pathname}>
    <Suspense fallback={<LoadingScreen />}>
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<ProtectedRoute />}>
        <Route path="entities/:id/report" element={<ReportPage />} />
        <Route path="buyers/:id/report" element={<LegacyRedirect />} />
        {/* A contract draft on paper: the browser's «Save as PDF» (0057). */}
        <Route path="policies/contracts/:draftId/print" element={<ContractPrintPage />} />
        {/* An endorsement on paper, for the policyholder's signature (0102). */}
        <Route path="policies/:id/endorsements/:endorsementId/print" element={<EndorsementPrintPage />} />
        {/* A technical account for the reinsurers (0113); RLS returns nothing
            to anyone but the desks that read reinsurance. */}
        <Route path="reinsurance/accounts/:accountId/print" element={<ReinsuranceAccountPrintPage />} />
        {/* A premium reconciliation statement on paper (0124); RLS as above. */}
        <Route path="premium/statements/:statementId/print" element={<PremiumStatementPrintPage />} />
        {/* A commercial offer on paper (0058); the role guard of /requests is
            not needed here — RLS returns nothing to anyone else. */}
        <Route path="requests/offers/:offerId/print" element={<OfferPrintPage />} />
        {/* The portal: its own shell, its own navigation, no staff sections.
            Still behind the password gate — a provisioned client must rotate
            their temporary password before reaching any of it. */}
        {/* The MFA step-up, standalone like the login page. */}
        <Route path="mfa/verify" element={<MfaVerifyPage />} />
        <Route element={<RequirePasswordChange />}>
          <Route element={<RequireMfa />}>
          <Route element={<PortalRedirect />}>
            <Route path="portal/offers/:offerId/print" element={<PortalOfferPrintPage />} />
            <Route path="portal/premium/statements/:statementId/print" element={<PortalStatementPrintPage />} />
            <Route path="portal" element={<PortalShell />}>
              <Route index element={<PortalHomePage />} />
              <Route path="policies" element={<PortalPoliciesPage />} />
              <Route path="limits" element={<PortalLimitsPage />} />
              <Route path="debt" element={<PortalDebtPage />} />
              <Route path="declarations" element={<PortalDeclarationsPage />} />
              <Route path="premium" element={<PortalPremiumPage />} />
              <Route path="premium/statements/:statementId" element={<PortalStatementPage />} />
              <Route path="overdues" element={<PortalOverduesPage />} />
              <Route path="claims" element={<PortalClaimsPage />} />
              <Route path="submissions" element={<PortalSubmissionsPage />} />
              <Route path="contracts" element={<PortalContractsPage />} />
              <Route path="offers" element={<PortalOffersPage />} />
              <Route path="offers/:offerId" element={<PortalOfferPage />} />
              <Route path="notices" element={<PortalNoticesPage />} />
              <Route path="account" element={<PortalAccountPage />} />
              {/* The user guide, portal face: the client topics only. */}
              <Route path="help" element={<PortalHelpPage />} />
              <Route path="help/:topicId" element={<PortalHelpPage />} />
              <Route path="help/term/:termId" element={<PortalHelpPage />} />
            </Route>
          </Route>
          </Route>
        </Route>

        <Route element={<AppShell />}>
          {/* Above the password gate: this is the one place a user holding
              a temporary password is allowed to be. */}
          <Route path="change-password" element={<ChangePasswordPage />} />

          {/* Unguarded: legacy redirects and the access notice itself */}
          <Route path="no-access" element={<NoAccessPage />} />
          <Route path="buyers" element={<LegacyRedirect />} />
          <Route path="buyers/*" element={<LegacyRedirect />} />
          <Route path="policyholders" element={<LegacyRedirect />} />
          <Route path="policyholders/*" element={<LegacyRedirect />} />

          {/* Everything below is unreachable until a temporary password
              has been rotated, then gated by the role map (navigation.ts) */}
          <Route element={<RequirePasswordChange />}>
            {/* Above the MFA gate: the policy sends people HERE to enrol. */}
            <Route path="account" element={<AccountPage />} />
            <Route element={<RequireMfa />}>
            <Route element={<PortalRedirect />}>
              <Route element={<RoleGuard />}>
                <Route index element={<DashboardPage />} />
                <Route path="agenda" element={<AgendaPage />} />
                {/* The user guide (docs/guide, compiled by scripts/guide): a shared tool like the Agenda. */}
                <Route path="help" element={<HelpPage />} />
                <Route path="help/:topicId" element={<HelpPage />} />
                <Route path="help/term/:termId" element={<HelpPage />} />
                <Route path="entities" element={<EntitiesPage />} />
                <Route path="entities/:id" element={<EntityDetailPage />} />
                <Route path="entities/:id/statements/new" element={<StatementFormPage />} />
                <Route
                  path="entities/:id/statements/:statementId/edit"
                  element={<StatementFormPage />}
                />
                <Route path="requests" element={<RequestsPage />} />
                <Route path="requests/:id" element={<RequestDetailPage />} />
                <Route path="requests/offers/:offerId/edit" element={<OfferPage />} />
                <Route path="ratings" element={<RatingsSection />} />
                <Route path="limits" element={<LimitsSection />} />
                <Route path="limits/:id" element={<LimitRequestPage />} />
                {/* «Кредитный анализ › Сектора» (0085): sector grades and country risk. */}
                <Route path="sectors" element={<SectorsSection />} />
                <Route path="sectors/:sectorId" element={<SectorPage />} />
                <Route path="permits" element={<PermitsPage />} />
                <Route path="reinsurance" element={<ReinsuranceSection />} />
                <Route path="reinsurance/:treatyId" element={<TreatyPage />} />
                <Route path="reinsurance/accounts/:accountId" element={<ReinsuranceAccountPage />} />
                <Route path="premium" element={<PremiumSection />} />
                <Route path="premium/statements/:statementId" element={<PremiumStatementPage />} />
                <Route path="reserves" element={<ReservesSection />} />
                <Route path="reserves/:valuationId" element={<ValuationPage />} />
                <Route path="sanctions" element={<SanctionsSection />} />
                <Route path="policies" element={<PoliciesSection />} />
                <Route path="policies/new" element={<PolicyFormPage />} />
                <Route path="policies/:id" element={<PolicyDetailPage />} />
                <Route path="policies/:id/edit" element={<PolicyFormPage />} />
                {/* Contract drafts (0057): viewer, editor, comparison. */}
                <Route path="policies/contracts/:draftId" element={<ContractViewPage />} />
                <Route path="policies/contracts/:draftId/edit" element={<ContractEditPage />} />
                <Route path="policies/contracts/:draftId/compare" element={<ContractComparePage />} />
                <Route path="declarations" element={<DeclarationsPage />} />
                <Route path="declarations/:id" element={<DeclarationDetailPage />} />
                <Route path="overdues" element={<OverduesPage />} />
                <Route path="overdues/:id" element={<OverdueDetailPage />} />
                <Route path="claims" element={<ClaimsHub />} />
                <Route path="claims/collection/:caseId" element={<CollectionPage />} />
                <Route path="claims/:id" element={<ClaimDetailPage />} />
                {/* Contracts and their templates are views of «Полисы» now. */}
                <Route path="contracts" element={<Navigate to={LEGACY_POLICY_VIEW_PATHS['/contracts']} replace />} />
                <Route path="wording" element={<Navigate to={LEGACY_POLICY_VIEW_PATHS['/wording']} replace />} />
                {/* The portfolios are the overview views of «Полисы» and «Кредитные лимиты». */}
                <Route path="portfolio/policies" element={<Navigate to={LEGACY_POLICY_VIEW_PATHS['/portfolio/policies']} replace />} />
                <Route path="portfolio/credit" element={<Navigate to={LEGACY_LIMIT_VIEW_PATHS['/portfolio/credit']} replace />} />
                <Route path="data" element={<DataSection />} />
                <Route path="data/requests/:id" element={<DataRequestPage />} />
                {/* The brochure is the fixed offer template now (no editor, no
                    media library): an old link lands on the submissions, where
                    offers are prepared. */}
                <Route path="brochure" element={<Navigate to="/requests" replace />} />
                <Route path="admin" element={<AdminPage />} />
                <Route path="admin/tokens" element={<TokensPage />} />
              </Route>
            </Route>
            </Route>
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
    </Suspense>
    </ErrorBoundary>
  )
}
