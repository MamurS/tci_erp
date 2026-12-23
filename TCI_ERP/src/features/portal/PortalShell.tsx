/**
 * The portal's frame. Same design system as the staff app - a policyholder
 * should not feel handed off to a different product - but a deliberately
 * plainer one: a few destinations, no badges, no queues, no counts. Nothing
 * here hints at the internal workflow behind it.
 */

import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { PageLoading } from '../../components/layout/PageLoading'
import { SignInNotice } from '../../auth/SignInNotice'
import { NewVersionNotice } from '../../components/layout/NewVersionNotice'
import { TourHost } from '../tour/TourHost'
import { useNewVersion } from '../../lib/useNewVersion'
import { DemoBanner, useDemoModeTabSync } from '../demo'
import { useTranslation } from 'react-i18next'
import { LogOut, Menu, X } from 'lucide-react'

import { useAuth } from '../../auth/AuthContext'
import { BrandMark, ErrorBoundary, PageHelpContext, TablePrefsContext } from '../../components/ui'
import { HelpButton, PageHelpLink } from '../help/HelpButton'
import { useHelpHotkey } from '../help/useHelpHotkey'
import { LanguageSwitcher } from '../../components/layout/LanguageSwitcher'
import { CriticalNotices, NoticeBell } from '../notices/PortalNoticeBar'
import { PORTAL_NAV_ITEMS } from './navigation'
import { useMyEntity } from './api'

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
  const headerRef = useRef<HTMLElement>(null)

  // The page reserves the scrollbar's gutter (index.css), and only the root
  // background paints there: without this the navy header would stop a
  // scrollbar's width short of the window edge. The root gets a navy band as
  // tall as the header, measured so it follows the header when it wraps.
  useEffect(() => {
    const root = document.documentElement
    const header = headerRef.current
    root.classList.add('portal-root')
    const observer = new ResizeObserver(() =>
      root.style.setProperty('--portal-header-h', `${header?.offsetHeight ?? 0}px`),
    )
    if (header) observer.observe(header)
    return () => {
      observer.disconnect()
      root.classList.remove('portal-root')
      root.style.removeProperty('--portal-header-h')
    }
  }, [])

  return (
    <div className="flex min-h-screen flex-col">
      <header ref={headerRef} data-brand-surface className="bg-gradient-to-r from-accent-700 to-accent-800 text-white">
        <div className="mx-auto flex w-full max-w-[96rem] flex-wrap items-center gap-x-1 gap-y-2 px-4 py-3 sm:gap-4 sm:px-6">
          <div className="flex flex-col">
            <BrandMark size="sm" inverse />
            <span className="mt-1 text-caption font-medium tracking-[0.18em] text-white/70 uppercase">
              {t('portal.title')}
            </span>
          </div>
          <div className="flex-1" />
          <NoticeBell />
          {/* The user guide, portal face (/portal/help); F1 does the same. */}
          <HelpButton inverse />
          <button
            type="button"
            aria-expanded={menuOpen}
            aria-controls="portal-menu"
            aria-label={t(menuOpen ? 'portal.menuClose' : 'portal.menuOpen')}
            data-tour="portal-nav"
            onClick={() => setMenuOpen((v) => !v)}
            className="flex size-11 items-center justify-center rounded-md text-white hover:bg-white/10 md:hidden"
          >
            {menuOpen ? <X className="size-6" /> : <Menu className="size-6" />}
          </button>
          <div className="hidden rounded-md bg-white/95 p-0.5 md:block">
            <LanguageSwitcher />
          </div>
          <div className="hidden flex-col items-end leading-tight md:flex">
            {/* The company, not the role: a portal user has exactly one role
                and being told so every page is noise. */}
            <span className="text-small font-semibold">{entity?.name ?? session?.user.email}</span>
            {entity && <span className="text-caption text-white/70">{session?.user.email}</span>}
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            className="hidden items-center gap-2 rounded-md px-3 py-2 text-small text-white/80 hover:bg-white/10 hover:text-white md:flex"
          >
            <LogOut className="size-4" />
            {t('auth.signOut')}
          </button>
        </div>
        {menuOpen && (
          <div id="portal-menu" className="border-t border-white/15 px-2 py-2 md:hidden">
            <nav className="grid grid-cols-2 gap-1">
              {PORTAL_NAV_ITEMS.map((item) => (
                <NavLink
                  key={item.key}
                  to={item.path}
                  end={item.path === '/portal'}
                  // The section that is open already: its link only closes the menu.
                  onClick={() => setMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex min-h-11 items-center rounded-md px-3 py-2 text-body ${
                      isActive ? 'bg-white/15 font-semibold text-white' : 'text-white/80 hover:bg-white/10 hover:text-white'
                    }`
                  }
                >
                  {t(`portal.nav.${item.key}`)}
                </NavLink>
              ))}
            </nav>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-3 border-t border-white/15 px-3 pt-3 pb-1">
              <div className="min-w-0 leading-tight">
                <div className="truncate text-small font-semibold">{entity?.name ?? session?.user.email}</div>
                {entity && <div className="truncate text-caption text-white/70">{session?.user.email}</div>}
              </div>
              <div className="rounded-md bg-white/95 p-0.5">
                <LanguageSwitcher />
              </div>
              <button
                type="button"
                onClick={() => void signOut()}
                className="-ml-3 flex min-h-11 items-center gap-2 rounded-md px-3 py-2 text-small text-white/80 hover:bg-white/10 hover:text-white"
              >
                <LogOut className="size-4" />
                {t('auth.signOut')}
              </button>
            </div>
          </div>
        )}
        <nav className="mx-auto hidden w-full max-w-[96rem] flex-wrap gap-1 px-4 md:flex" data-tour="portal-nav">
          {PORTAL_NAV_ITEMS.map((item) => (
            <NavLink
              key={item.key}
              to={item.path}
              end={item.path === '/portal'}
              className={({ isActive }) =>
                `border-b-[3px] px-3 py-3 text-body transition-colors ${
                  isActive
                    ? 'border-accent-400 font-semibold text-white'
                    : 'border-transparent text-white/70 hover:text-white'
                }`
              }
            >
              {t(`portal.nav.${item.key}`)}
            </NavLink>
          ))}
        </nav>
      </header>

      <DemoBanner />
      <main className="mx-auto w-full max-w-[96rem] flex-1 px-4 py-7 sm:px-6">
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
      <NewVersionNotice stale={newVersion} />
      <TourHost />
    </div>
  )
}
