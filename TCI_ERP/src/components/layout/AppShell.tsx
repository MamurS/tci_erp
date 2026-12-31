import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'

import type { GlobalSearchHandle } from './GlobalSearch'
import { PageSearchProvider } from './pageSearchContext'
import { Header } from './Header'
import { Sidebar } from './Sidebar'
import { SidebarToggle } from './SidebarToggle'
import { isPaletteShortcut } from './commandPalette'
import {
  PEEK_CLOSE_MS,
  PEEK_OPEN_MS,
  SIDEBAR_KEY,
  isSidebarShortcut,
  parseSidebarState,
} from './shell'
import type { SidebarState } from './shell'
import { PageLoading } from './PageLoading'
import { SignInNotice } from '../../auth/SignInNotice'
import { NewVersionNotice } from './NewVersionNotice'
import { TourHost } from '../../features/tour/TourHost'
import { useNewVersion } from '../../lib/useNewVersion'
import { DemoBanner, useDemoModeTabSync } from '../../features/demo'
import { useUiScaleValue } from '../../lib/uiScale'
import { useAuth } from '../../auth/AuthContext'
import { effectiveRoles } from '../../lib/roleGrouping'
import { ErrorBoundary } from '../ui/ErrorBoundary'
import { DOCK_MENU_FROM_REM, useDock } from '../ui/dock'
import { LayerScope, Portal } from '../ui/Overlay'
import { TablePrefsContext } from '../ui/tablePrefs'
import { PageHelpContext } from '../ui/pageHelp'
import { PageHelpLink } from '../../features/help/HelpButton'
import { useHelpHotkey } from '../../features/help/useHelpHotkey'
import {
  availableWorkspaces,
  rememberWorkspace,
  currentWorkspace,
  workspaceHome,
} from './workspaces'
import type { WorkspaceKey } from './workspaces'

/** The `lg` breakpoint (index.css): 64rem of the ROOT font size, so it moves
 * with the interface text size (lib/uiScale.ts) as the CSS breakpoints do. */
const DESKTOP_REM = 64

function desktopQuery(): string {
  const rootPx = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
  return `(min-width: ${DESKTOP_REM * rootPx}px)`
}

function readSidebar(): SidebarState {
  try {
    return parseSidebarState(window.localStorage.getItem(SIDEBAR_KEY))
  } catch {
    return 'open'
  }
}

/**
 * The role workspace on screen IS the acting role's (0063): opening a page
 * never switches it. Switching acts in the chosen workspace's role (the
 * server is told, every query refetched) and lands on its first tool.
 */
function useWorkspace() {
  const { heldRoles, actingRole, grouping, switchActingRole } = useAuth()
  const navigate = useNavigate()
  const workspace = currentWorkspace(heldRoles, actingRole, grouping)?.key ?? null

  const switchTo = useCallback(
    (key: WorkspaceKey) => {
      const target = availableWorkspaces(heldRoles, grouping).find((w) => w.key === key)
      if (!target) return
      rememberWorkspace(key)
      navigate(workspaceHome(effectiveRoles(heldRoles, target.role, grouping), target))
      switchActingRole(target.role).catch((error: unknown) => {
        console.error('Failed to switch the acting role', error)
      })
    },
    [heldRoles, grouping, navigate, switchActingRole],
  )

  return { workspace, switchTo }
}

function useIsDesktop(): boolean {
  const scale = useUiScaleValue()
  const [matches, setMatches] = useState(() =>
    typeof window === 'undefined' ? true : window.matchMedia(desktopQuery()).matches,
  )
  useEffect(() => {
    const query = window.matchMedia(desktopQuery())
    const onChange = () => setMatches(query.matches)
    onChange()
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [scale])
  return matches
}

/** id of the navigation panel, for the toggle's aria-controls. */
const SIDEBAR_ID = 'app-sidebar'

/**
 * The staff frame, with the sidebar of the Claude app. On a desktop the panel
 * is pinned or hidden (remembered per browser), and its toggle is ONE button
 * in a fixed layer above everything, 20px in and centred in the 64px top row,
 * in every state — it never moves and never changes size; only its colours
 * follow what is behind it (navy panel or white top bar).
 *
 * Hidden, resting the pointer on the toggle or on the 8px strip at the left
 * window edge for PEEK_OPEN_MS shows the whole panel over the content (the
 * page does not move); it goes away PEEK_CLOSE_MS after the pointer has left
 * both, on Esc, and on a click outside. Clicking the toggle while peeking pins
 * the panel where it is. Nothing is animated: pin, unpin and peek are instant.
 * Below 1024px the panel is a drawer. Ctrl/⌘ B toggles it, Ctrl/⌘ K puts the
 * cursor in the one search field of the top bar.
 */
export function AppShell() {
  const newVersion = useNewVersion()
  useDemoModeTabSync()
  // F1: the user guide's topic for the page that is open.
  useHelpHotkey()
  const { session } = useAuth()
  const userId = session?.user.id ?? 'anonymous'
  const tablePrefs = useMemo(() => ({ user: userId, defaultDensity: 'regular' as const, stackOnPhone: 'registers' as const }), [userId])
  const isDesktop = useIsDesktop()
  const [docked, setDocked] = useState<SidebarState>(readSidebar)
  const [peeking, setPeeking] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const searchRef = useRef<GlobalSearchHandle>(null)
  const openTimer = useRef<number | undefined>(undefined)
  const closeTimer = useRef<number | undefined>(undefined)
  const peekRef = useRef<HTMLDivElement>(null)
  const toggleRef = useRef<HTMLDivElement>(null)
  const { pathname } = useLocation()
  const { workspace, switchTo } = useWorkspace()
  const workspaceProps = { workspace, onSwitchWorkspace: switchTo }

  // A form beside the page needs the room more than the menu does (dock.ts):
  // it steps aside, still a peek away, and comes back with the form's end.
  const form = useDock()
  const aside = form.open && form.windowRem < DOCK_MENU_FROM_REM
  const pinned = isDesktop && docked === 'open' && !aside
  const collapsed = isDesktop && !pinned
  const showPeek = collapsed && peeking

  const clearTimers = () => {
    window.clearTimeout(openTimer.current)
    window.clearTimeout(closeTimer.current)
  }

  const dock = useCallback((next: SidebarState) => {
    window.clearTimeout(openTimer.current)
    window.clearTimeout(closeTimer.current)
    setDocked(next)
    setPeeking(false)
    try {
      window.localStorage.setItem(SIDEBAR_KEY, next)
    } catch {
      // a per-browser convenience; nothing to do when storage is blocked
    }
  }, [])

  const toggle = useCallback(() => {
    if (isDesktop) dock(docked === 'open' ? 'closed' : 'open')
    else setDrawerOpen((v) => !v)
  }, [isDesktop, docked, dock])

  // Hover intent: open after a short rest, so passing over the corner does
  // not flash the panel; close a little after the pointer has left.
  const schedulePeek = () => {
    if (!collapsed) return
    window.clearTimeout(closeTimer.current)
    if (peeking) return
    window.clearTimeout(openTimer.current)
    openTimer.current = window.setTimeout(() => setPeeking(true), PEEK_OPEN_MS)
  }
  const scheduleUnpeek = () => {
    clearTimers()
    closeTimer.current = window.setTimeout(() => setPeeking(false), PEEK_CLOSE_MS)
  }

  useEffect(() => () => clearTimers(), [])

  // A peek or a drawer never outlives the page it was opened on.
  useEffect(() => {
    setPeeking(false)
    setDrawerOpen(false)
  }, [pathname])

  // A click anywhere but the panel and its toggle puts the peek away.
  useEffect(() => {
    if (!showPeek) return
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node
      if (peekRef.current?.contains(target) || toggleRef.current?.contains(target)) return
      setPeeking(false)
    }
    window.addEventListener('mousedown', onDown)
    return () => window.removeEventListener('mousedown', onDown)
  }, [showPeek])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isPaletteShortcut(e)) {
        e.preventDefault()
        searchRef.current?.focus()
      } else if (isSidebarShortcut(e)) {
        e.preventDefault()
        toggle()
      } else if (e.key === 'Escape') {
        setPeeking(false)
        setDrawerOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggle])

  return (
    <PageSearchProvider>
      <div className="flex min-h-screen bg-frame">
        {isDesktop && (
          // The one toggle. It comes BEFORE the panel in the document, so Tab
          // goes from it straight into the menu while the panel is shown.
          <div
            ref={toggleRef}
            // Above the panel it opens (the drawer layer), below any dialog.
            className="fixed top-4 left-5 z-[calc(var(--z-drawer)_+_1)]"
            onMouseEnter={schedulePeek}
            onMouseLeave={collapsed ? scheduleUnpeek : undefined}
          >
            <LayerScope layer="drawer">
              <SidebarToggle
                action={pinned ? 'hide' : 'show'}
                tone="inverse"
                expanded={pinned || showPeek}
                controls={SIDEBAR_ID}
                onClick={() => (aside ? setPeeking((v) => !v) : dock(pinned ? 'closed' : 'open'))}
              />
            </LayerScope>
          </div>
        )}

        {pinned && (
          <div className="sticky top-0 z-sticky h-screen shrink-0">
            <Sidebar id={SIDEBAR_ID} variant="docked" {...workspaceProps} />
          </div>
        )}

        {collapsed && !showPeek && (
          // The hot strip along the left window edge.
          <div
            aria-hidden
            className="fixed inset-y-0 left-0 z-[calc(var(--z-drawer)_-_1)] w-2"
            onMouseEnter={schedulePeek}
            onMouseLeave={scheduleUnpeek}
          />
        )}

        {showPeek && (
          // The same panel as pinned, flush with the left edge and over the
          // top bar and the content, which do not move.
          <div
            ref={peekRef}
            className="fixed inset-y-0 left-0 z-drawer shadow-pop"
            onMouseEnter={schedulePeek}
            onMouseLeave={scheduleUnpeek}
            onBlur={(e) => {
              const next = e.relatedTarget as Node | null
              if (next && !peekRef.current?.contains(next) && !toggleRef.current?.contains(next))
                setPeeking(false)
            }}
          >
            {/* The peeking panel stays in the shell (Tab goes from the toggle
              straight into it) but is a layer: what opens in it goes above. */}
            <LayerScope layer="drawer">
              <Sidebar id={SIDEBAR_ID} variant="peek" {...workspaceProps} />
            </LayerScope>
          </div>
        )}

        {!isDesktop && drawerOpen && (
          <Portal layer="drawer">
            <div
              data-backdrop
              className="fixed inset-y-0 left-0 z-drawer w-screen bg-scrim/40 backdrop-blur-[2px]"
              onClick={() => setDrawerOpen(false)}
              aria-hidden="true"
            />
            <div
              data-overlay="drawer"
              className="fixed inset-y-0 left-0 z-drawer shadow-pop"
            >
              <Sidebar
                id={SIDEBAR_ID}
                variant="drawer"
                onToggle={() => setDrawerOpen(false)}
                onNavigate={() => setDrawerOpen(false)}
                {...workspaceProps}
              />
            </div>
          </Portal>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Demo world (0096): a slim bar for the whole session, so nothing moves. */}
          <DemoBanner />
          <Header
            searchRef={searchRef}
            toggleSlot={pinned ? 'none' : isDesktop ? 'spacer' : 'button'}
            onShowSidebar={() => setDrawerOpen(true)}
            sidebarId={SIDEBAR_ID}
          />
          <main className="mx-auto w-full max-w-[160rem] flex-1 bg-canvas px-4 py-6 sm:px-6 lg:px-8 lg:py-7">
            <SignInNotice accountPath="/account" />
            <TablePrefsContext.Provider value={tablePrefs}>
              <PageHelpContext.Provider value={PageHelpLink}>
                <Suspense fallback={<PageLoading />}>
                  <ErrorBoundary page resetKey={pathname}>
                    <Outlet />
                  </ErrorBoundary>
                </Suspense>
              </PageHelpContext.Provider>
            </TablePrefsContext.Provider>
          </main>
        </div>
        <NewVersionNotice stale={newVersion} />
        <TourHost />
      </div>
    </PageSearchProvider>
  )
}
