import { useRef, useState } from 'react'
import type { RefObject } from 'react'
import { DisplaySettings } from '../../features/account/UiScalePicker'
import { DemoModeSwitch } from '../../features/demo'
import { Link, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ChevronDown, Compass, LogOut, UserRound } from 'lucide-react'

import { useAuth } from '../../auth/AuthContext'
import { Portal, anchoredStyle, remToPx, useAnchoredPlacement, useDismiss, useLayerZ } from '../ui'
import { startTour } from '../../features/tour/registry'
import { GlobalSearch } from './GlobalSearch'
import type { GlobalSearchHandle } from './GlobalSearch'
import { LanguageSwitcher } from './LanguageSwitcher'
import { HelpButton } from '../../features/help/HelpButton'
import { SidebarToggle } from './SidebarToggle'
import { navIcon } from './navIcons'
import { sectionFor } from './shell'

interface HeaderProps {
  /** The one search field (Ctrl/⌘ K puts the cursor in it). */
  searchRef: RefObject<GlobalSearchHandle | null>
  /**
   * What sits at the top bar's left edge: nothing (pinned panel), a blank of
   * the toggle's size (desktop, hidden panel — the fixed toggle of AppShell
   * is drawn over it), or the drawer's open button (small screens).
   */
  toggleSlot: 'none' | 'spacer' | 'button'
  /** Opens the drawer (toggleSlot 'button'). */
  onShowSidebar: () => void
  /** id of the panel the drawer button controls. */
  sidebarId: string
}

/** Initials for the avatar: first letters of the e-mail's local part words. */
function initials(email: string | undefined): string {
  if (!email) return '·'
  const local = email.split('@')[0] ?? ''
  const parts = local.split(/[._-]+/).filter(Boolean)
  return (
    ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || local[0]?.toUpperCase() || '·'
  )
}

export function Header({ searchRef, toggleSlot, onShowSidebar, sidebarId }: HeaderProps) {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const section = sectionFor(pathname)
  const SectionIcon = section ? navIcon(section.key) : null
  const { session, roles, heldRoles, signOut } = useAuth()
  const actingName = roles.map((r) => t(`roles.${r}`)).join(' + ')
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const email = session?.user.email

  const popupRef = useRef<HTMLDivElement>(null)
  const zIndex = useLayerZ('dropdown')
  // The top bar has backdrop-filter, which makes it the containing block of
  // anything fixed inside it: the menu is portalled to <body> (Overlay.tsx).
  const place = useAnchoredPlacement(menuRef, menuOpen, { align: 'end', width: remToPx(19) })
  useDismiss(menuOpen, [menuRef, popupRef], () => setMenuOpen(false))

  return (
    <header className="sticky top-0 z-sticky flex h-16 items-center gap-3 bg-frame/80 px-4 backdrop-blur-xl text-slate-800 sm:gap-4 sm:px-6">
      {/* 20px in and centred 32px down — the toggle's one position. */}
      {toggleSlot === 'spacer' && <span aria-hidden className="-ml-1 size-9 shrink-0" />}
      {toggleSlot === 'button' && (
        <div className="-ml-1">
          <SidebarToggle
            action="show"
            tone="inverse"
            expanded={false}
            controls={sidebarId}
            onClick={onShowSidebar}
          />
        </div>
      )}
      {/* Beside a pinned menu the section is already named twice: the menu
          marks it and the page is titled with it. The search gets the room. */}
      {toggleSlot !== 'none' && section && SectionIcon && (
        <Link
          to={section.path}
          // Shrinks before the search and the menu do: a long section name
          // (uz, at a large text size) is cut with an ellipsis, never pushing
          // the user menu off the screen.
          className="hidden min-w-0 items-center gap-2 text-body font-semibold text-slate-700 hover:text-slate-800 md:flex xl:shrink-0"
          title={t(`nav.${section.key}`)}
        >
          <SectionIcon className="size-[1.125rem] shrink-0 text-slate-600" strokeWidth={2} />
          <span className="truncate">{t(`nav.${section.key}`)}</span>
        </Link>
      )}
      <GlobalSearch ref={searchRef} />

      {/* The user guide for this page (F1 does the same). */}
      <HelpButton inverse />
      {/* A setting, not a tool: below a very wide screen it lives in the user
          menu, and the search keeps the width. */}
      <div className="hidden shrink-0 2xl:block">
        <LanguageSwitcher />
      </div>

      <div className="relative" ref={menuRef} data-tour="user-menu">
        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          className="flex items-center gap-3 rounded-md py-1 pr-2 pl-1 transition-colors hover:bg-white/70"
        >
          <span className="flex size-8 items-center justify-center rounded-full bg-accent-600 text-caption font-semibold text-white">
            {initials(email)}
          </span>
          {/* The name and role need the room of a wide screen; below `2xl` the
              avatar and the menu carry them (and the size follows the text size). */}
          <span className="hidden max-w-[13.75rem] flex-col items-start leading-tight 2xl:flex">
            <span className="w-full truncate text-small font-semibold text-slate-800">{email}</span>
            {/* The acting role (0063): what the database answers for now. */}
            <span className="w-full truncate text-caption text-slate-600" data-testid="acting-role">
              {roles.length
                ? heldRoles.length > 1
                  ? t('roles.actingAs', { role: actingName })
                  : actingName
                : t('roles.unassigned')}
            </span>
          </span>
          <ChevronDown className="size-4 text-slate-500" />
        </button>

        {menuOpen && place && (
          <Portal layer="dropdown">
            <div
              ref={popupRef}
              role="menu"
              data-overlay="menu"
              style={anchoredStyle(place, zIndex)}
              className="animate-fade-in scrollbar-thin overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-pop"
            >
              <div className="border-b border-slate-100 px-4 py-3">
                <div className="truncate text-small font-semibold text-slate-800">{email}</div>
                <div className="mt-0.5 text-caption leading-snug text-slate-600">
                  {roles.length
                    ? t('roles.actingAs', { role: actingName })
                    : t('roles.unassigned')}
                </div>
                {heldRoles.length > 1 && (
                  <div className="mt-1 text-caption leading-snug text-slate-600">
                    {t('roles.held', { roles: heldRoles.map((r) => t(`roles.${r}`)).join(', ') })}
                  </div>
                )}
              </div>
              <div className="border-b border-slate-100 px-4 py-3 2xl:hidden">
                <LanguageSwitcher />
              </div>
              {/* Text size (0081) and zoom (0076), one click away. */}
              <div className="border-b border-slate-100 px-4 py-3">
                <DisplaySettings compact />
              </div>
              {/* Demo data (0096): the person's own world, one click away. */}
              <div className="border-b border-slate-100 px-4 py-3">
                <DemoModeSwitch compact />
              </div>
              {/* Password, second factor and sessions live on the account page. */}
              <Link
                to="/account"
                role="menuitem"
                onClick={() => setMenuOpen(false)}
                className="flex items-center gap-3 px-4 py-2 text-small text-slate-700 hover:bg-slate-50"
              >
                <UserRound className="size-4 text-slate-500" />
                {t('account.title')}
              </Link>
              {/* The acting role's guided tour, again (features/tour). */}
              <button
                type="button"
                role="menuitem"
                data-tour="tour-replay"
                onClick={() => {
                  setMenuOpen(false)
                  startTour()
                }}
                className="flex w-full items-center gap-3 px-4 py-2 text-small text-slate-700 hover:bg-slate-50"
              >
                <Compass className="size-4 text-slate-500" />
                {t('tour.ui.takeTour')}
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => void signOut()}
                className="flex w-full items-center gap-3 px-4 py-2 text-small text-slate-700 hover:bg-slate-50"
              >
                <LogOut className="size-4 text-slate-500" />
                {t('auth.signOut')}
              </button>
            </div>
          </Portal>
        )}
      </div>
    </header>
  )
}
