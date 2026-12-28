/**
 * The portal's frame. Same design system as the staff app - a policyholder
 * should not feel handed off to a different product - but a deliberately
 * plainer one: the sections on the left in the order of the policyholder's
 * business, no badges, no queues, no counts. Nothing here hints at the
 * internal workflow behind it. Below 64rem the sections sit behind a menu.
 */

import { Suspense, useEffect, useMemo, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { PageLoading } from '../../components/layout/PageLoading'
import { SignInNotice } from '../../auth/SignInNotice'
import { NewVersionNotice } from '../../components/layout/NewVersionNotice'
import { TourHost } from '../tour/TourHost'
import { useNewVersion } from '../../lib/useNewVersion'
import { DemoBanner, useDemoModeTabSync } from '../demo'
import { useTranslation } from 'react-i18next'
import { AlarmClock, CircleUserRound, ClipboardList, FileCheck2, FileText, FileWarning, Handshake, House, Inbox, LogOut, Menu, Scale, ShieldCheck, Wallet, X } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import { useAuth } from '../../auth/AuthContext'
import { BrandMark, ErrorBoundary, PageHelpContext, TablePrefsContext } from '../../components/ui'
import { HelpButton, PageHelpLink } from '../help/HelpButton'
import { useHelpHotkey } from '../help/useHelpHotkey'
import { LanguageSwitcher } from '../../components/layout/LanguageSwitcher'
import { CriticalNotices, NoticeBell } from '../notices/PortalNoticeBar'
import { PORTAL_ACCOUNT, PORTAL_NAV_GROUPS } from './navigation'
import type { PortalNavItem } from './navigation'
import { useMyEntity } from './api'

const ICONS: Record<string, LucideIcon> = {
  home: House,
  policies: FileText,
  limits: ShieldCheck,
  declarations: ClipboardList,
  debt: Scale,
  premium: Wallet,
  overdues: AlarmClock,
  claims: FileWarning,
  submissions: Inbox,
  offers: Handshake,
  contracts: FileCheck2,
  account: CircleUserRound,
}

/** One section's link, the same in the panel and in the phone's menu. */
function Section({ item, onOpen }: { item: PortalNavItem; onOpen?: () => void }) {
  const { t } = useTranslation()
  const Icon = ICONS[item.key] ?? FileText
  return (
    <NavLink
      to={item.path}
      end={item.path === '/portal'}
      onClick={onOpen}
      className={({ isActive }) =>
        `flex min-h-11 items-center gap-3 rounded-md px-3 py-2 text-body transition-colors ${
          isActive ? 'bg-white font-semibold text-accent-700 shadow-card' : 'text-slate-700 hover:bg-white/70 hover:text-slate-800'
        }`
      }
    >
      <Icon className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
      <span className="min-w-0 leading-snug">{t(`portal.nav.${item.key}`)}</span>
    </NavLink>
  )
}

function Sections({ onOpen }: { onOpen?: () => void }) {
  const { t } = useTranslation()
  return (
    <>
      {PORTAL_NAV_GROUPS.map((group) => (
        <div key={group.key ?? 'first'}>
          {group.key && <p className="mb-1 px-3 text-caption font-medium text-slate-600">{t(`portal.groups.${group.key}`)}</p>}
          <div className="flex flex-col gap-0.5">
            {group.items.map((item) => (
              <Section key={item.key} item={item} onOpen={onOpen} />
            ))}
          </div>
        </div>
      ))}
    </>
  )
}

export function PortalShell() {
  const { pathname } = useLocation()
  const newVersion = useNewVersion()
  useDemoModeTabSync()
  // F1: the guide's topic for the portal page that is open.
  useHelpHotkey()
  const { t } = useTranslation()
  const { session, signOut } = useAuth()
  // A policyholder reads a few rows at a time: relaxed rows by default.
  const userId = session?.user.id ?? 'anonymous'
  const tablePrefs = useMemo(() => ({ user: userId, defaultDensity: 'relaxed' as const, stackOnPhone: 'all' as const }), [userId])
  const { data: entity } = useMyEntity()
  // A phone: one row of header, and the sections behind a menu button.
  const [menuOpen, setMenuOpen] = useState(false)
  useEffect(() => setMenuOpen(false), [pathname])

  const signOutButton = (
    <button
      type="button"
      onClick={() => void signOut()}
      className="flex min-h-11 w-full items-center gap-3 rounded-md px-3 py-2 text-body text-slate-700 hover:bg-white/70 hover:text-slate-800"
    >
      <LogOut className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
      {t('auth.signOut')}
    </button>
  )
  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <DemoBanner />
      <div className="flex min-w-0 flex-1">
        <aside
          className="sticky top-0 hidden h-screen w-[calc(14.75rem*var(--ui-text,1))] shrink-0 flex-col bg-frame text-slate-800 lg:flex"
          aria-label={t('nav.title')}
        >
          <div className="px-6 pt-5 pb-4">
            <BrandMark size="sm" inverse />
            <p className="mt-1 text-caption font-medium text-slate-600">{t('portal.title')}</p>
          </div>
          <nav className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-3 py-2" data-tour="portal-nav">
            <Sections />
          </nav>
          <div className="flex flex-col gap-0.5 border-t border-slate-200 px-3 py-3">
            <Section item={PORTAL_ACCOUNT} />
            {signOutButton}
          </div>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-sticky bg-frame/85 text-slate-800 backdrop-blur-xl">
            <div className="flex min-h-16 w-full items-center gap-x-1 px-4 py-2 sm:gap-x-3 sm:px-6 lg:px-8">
              <div className="flex flex-col lg:hidden">
                <BrandMark size="sm" inverse />
                <span className="mt-1 text-caption font-medium text-slate-600">{t('portal.title')}</span>
              </div>
              {/* The company, not the role: a portal user has exactly one role
                  and being told so every page is noise. */}
              <div className="hidden min-w-0 leading-tight lg:block">
                <p className="truncate text-body font-semibold">{entity?.name ?? session?.user.email}</p>
                {entity && <p className="truncate text-caption text-slate-600">{session?.user.email}</p>}
              </div>
              <div className="flex-1" />
              <NoticeBell />
              {/* The user guide, portal face (/portal/help); F1 does the same. */}
              <HelpButton inverse />
              <div className="hidden rounded-md bg-white p-0.5 lg:block">
                <LanguageSwitcher />
              </div>
              <button
                type="button"
                aria-expanded={menuOpen}
                aria-controls="portal-menu"
                aria-label={t(menuOpen ? 'portal.menuClose' : 'portal.menuOpen')}
                data-tour="portal-nav"
                onClick={() => setMenuOpen((v) => !v)}
                className="flex size-11 items-center justify-center rounded-md text-slate-800 hover:bg-white/70 lg:hidden"
              >
                {menuOpen ? <X className="size-6" /> : <Menu className="size-6" />}
              </button>
            </div>
            {menuOpen && (
              <div id="portal-menu" className="scrollbar-thin max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-slate-200 bg-frame px-3 py-3 lg:hidden">
                <nav className="grid gap-4 sm:grid-cols-2">
                  <Sections onOpen={() => setMenuOpen(false)} />
                </nav>
                <div className="mt-3 border-t border-slate-200 pt-3">
                  <Section item={PORTAL_ACCOUNT} onOpen={() => setMenuOpen(false)} />
                  {signOutButton}
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-3 px-3">
                    <div className="min-w-0 leading-tight">
                      <p className="text-small font-semibold">{entity?.name ?? session?.user.email}</p>
                      {entity && <p className="text-caption text-slate-600">{session?.user.email}</p>}
                    </div>
                    <div className="rounded-md bg-white p-0.5">
                      <LanguageSwitcher />
                    </div>
                  </div>
                </div>
              </div>
            )}
          </header>
          <main className="mx-auto w-full max-w-[96rem] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-7">
            <SignInNotice accountPath="/portal/account" />
            <TablePrefsContext.Provider value={tablePrefs}>
              <PageHelpContext.Provider value={PageHelpLink}>
                <Suspense fallback={<PageLoading />}>
                  <ErrorBoundary page resetKey={pathname}>
                    <CriticalNotices />
                    <Outlet />
                  </ErrorBoundary>
                </Suspense>
              </PageHelpContext.Provider>
            </TablePrefsContext.Provider>
          </main>
        </div>
      </div>
      <NewVersionNotice stale={newVersion} />
      <TourHost />
    </div>
  )
}
