/**
 * A signed-in browser with no backend: the app is built against
 * https://stub.supabase.co (playwright.config.ts) and every Supabase call is
 * answered here, so an e2e test needs no credentials and no network and can
 * never write anything anywhere.
 *
 * Reads answer with an empty list (or null for a single row) unless a test
 * passes rows for a resource; writes answer with an empty success.
 */

import type { BrowserContext } from '@playwright/test'

import { ALL_TOUR_IDS } from '../../src/features/tour/registry'

export const STUB_URL = 'https://stub.supabase.co'
const STORAGE_KEY = 'sb-stub-auth-token'

export const STUB_USER_ID = '00000000-0000-4000-8000-000000000001'

export type Lang = 'en' | 'ru' | 'uz'
export const LANGS: readonly Lang[] = ['en', 'ru', 'uz']

export interface StubOptions {
  lang?: Lang
  roles?: readonly string[]
  /** localStorage 'tci-erp-sidebar': 'open' (pinned) or 'closed'. */
  sidebar?: 'open' | 'closed'
  /** Rows per REST resource name (table, view or rpc), e.g. { legal_entities: [...] }. */
  rows?: Record<string, unknown>
  /** The signed-in user; a stub id and e2e.user@demo.invalid by default. */
  user?: { id: string; email: string }
  /** false: no session is seeded, so the app starts signed out (/login). */
  signedIn?: boolean
  /** A JWT-shaped access token carrying this `session_id` claim (unsigned —
   * the stub never checks it). Off by default: screens keyed on the session
   * (the sign-in notice) then stay quiet. */
  sessionId?: string
  /** Answers a REST call before `rows` and the defaults (undefined: fall
   * through) — e.g. replaying recorded fixtures (e2e/layout/fixtures.ts). */
  respond?: (request: StubRequest) => StubReply | undefined
  /** The person's zoom, kept for the stub's screen (ui_screens, 0156). 100 by
   * default: the geometry the layout specs were written for; the scaled
   * screens are checked by e2e/layout/scale.spec.ts. null = automatic. */
  uiScale?: number | null
  /** The person's text size, as the zoom. */
  uiTextScale?: number | null
  /** The screen the browser reports, whatever the window's size. */
  screen?: { width: number; height: number }
  /** The person's colour theme and light / dark mode (0082). */
  uiTheme?: string
  uiMode?: string
  /** The person's text on coloured badges (0089); null = the app default. */
  uiBadgeInk?: 'white' | 'dark' | null
  /** The person's guided tour progress (tci.user_profiles.ui_tour_state,
   * 0098). By default EVERY tour is recorded as completed, so no tour covers
   * the screens a test looks at; e2e/shell/tour.spec.ts passes its own. */
  tourState?: Record<string, unknown> | null
  /** The person's demo world (0096): true shows the demo banner above every
   * page. Undefined: the default reply (no profile row, normal mode). */
  demoMode?: boolean
}

/** Every tour completed early in 2026: nothing starts by itself. */
export function allToursCompleted(): Record<string, unknown> {
  return Object.fromEntries(
    ALL_TOUR_IDS.map((id) => [id, { status: 'completed', last_step: 0, at: '2026-01-01T00:00:00.000Z' }]),
  )
}

/** A REST call as the stub sees it. */
export interface StubRequest {
  method: string
  /** Table, view or rpc name, without /rest/v1/ and rpc/. */
  resource: string
  rpc: boolean
  url: URL
  /** The request wants one object (Accept: application/vnd.pgrst.object). */
  single: boolean
  body: string | null
}

export interface StubReply {
  status?: number
  json: unknown
  headers?: Record<string, string>
}

function fakeSession(id = STUB_USER_ID, email = 'e2e.user@demo.invalid', sessionId?: string) {
  const now = Math.floor(Date.now() / 1000)
  const user = {
    id,
    aud: 'authenticated',
    role: 'authenticated',
    email,
    app_metadata: { provider: 'email' },
    user_metadata: {},
    created_at: '2026-01-01T00:00:00Z',
  }
  return {
    access_token: sessionId
      ? [
          Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64'),
          Buffer.from(JSON.stringify({ sub: id, role: 'authenticated', session_id: sessionId })).toString('base64'),
          'stub-signature',
        ].join('.')
      : 'stub-access-token',
    refresh_token: 'stub-refresh-token',
    token_type: 'bearer',
    expires_in: 3600 * 24 * 365,
    expires_at: now + 3600 * 24 * 365,
    user,
  }
}

export async function stubBackend(context: BrowserContext, options: StubOptions = {}): Promise<void> {
  const {
    lang = 'ru',
    roles = ['commercial_underwriter'],
    sidebar = 'open',
    rows = {},
    user,
    respond,
    signedIn = true,
    sessionId,
    uiScale = 100,
    uiTextScale = 100,
    screen = { width: 1440, height: 900 },
    uiTheme = 'blue',
    uiMode = 'light',
    uiBadgeInk = null,
    tourState = allToursCompleted(),
    demoMode,
  } = options
  const session = fakeSession(user?.id, user?.email, sessionId)
  const uiScreens = {
    [`${Math.max(screen.width, screen.height)}x${Math.min(screen.width, screen.height)}`]: {
      ...(uiScale !== null && { scale: uiScale }),
      ...(uiTextScale !== null && { text: uiTextScale }),
    },
  }
  await context.addInitScript(({ width, height }) => {
    Object.defineProperty(window.screen, 'width', { get: () => width, configurable: true })
    Object.defineProperty(window.screen, 'height', { get: () => height, configurable: true })
  }, screen)

  await context.addInitScript(
    ([key, value, language, side, sizes, theme, mode]) => {
      // Only on the first load of the test: a test that toggles the sidebar
      // and reloads must see what it chose.
      if (sessionStorage.getItem('e2e-seeded')) return
      sessionStorage.setItem('e2e-seeded', '1')
      if (value) localStorage.setItem(key, value)
      localStorage.setItem('i18nextLng', language)
      localStorage.setItem('tci-erp-lang', language)
      localStorage.setItem('tci-erp-sidebar', side)
      localStorage.setItem('tci-erp-ui-screens', sizes)
      localStorage.setItem('tci-erp-ui-theme', theme)
      localStorage.setItem('tci-erp-ui-mode', mode)
    },
    [
      STORAGE_KEY,
      signedIn ? JSON.stringify(session) : '',
      lang,
      sidebar,
      JSON.stringify(uiScreens),
      uiTheme,
      uiMode,
    ] as const,
  )

  await context.route(`${STUB_URL}/auth/v1/**`, async (route) => {
    const url = route.request().url()
    if (url.includes('/user')) return route.fulfill({ json: session.user })
    if (url.includes('/factors') || url.includes('/logout')) return route.fulfill({ json: {} })
    return route.fulfill({ json: session })
  })

  await context.route(`${STUB_URL}/storage/v1/**`, (route) => route.fulfill({ json: [] }))

  await context.route(`${STUB_URL}/rest/v1/**`, async (route) => {
    const request = route.request()
    const { pathname } = new URL(request.url())
    const resource = pathname.replace(/^\/rest\/v1\/(rpc\/)?/, '')
    const single = (request.headers()['accept'] ?? '').includes('vnd.pgrst.object')

    // The text size is the stub's, whatever a recorded fixture says.
    const url = new URL(request.url())
    if (resource === 'user_profiles' && request.method() === 'GET' && url.searchParams.get('select') === 'ui_screens') {
      const row = { ui_screens: uiScreens }
      return route.fulfill({ json: single ? row : [row] })
    }
    if (resource === 'user_profiles' && request.method() === 'GET' && url.searchParams.get('select') === 'ui_theme,ui_mode') {
      const row = { ui_theme: uiTheme, ui_mode: uiMode }
      return route.fulfill({ json: single ? row : [row] })
    }
    if (resource === 'user_profiles' && request.method() === 'GET' && url.searchParams.get('select') === 'ui_badge_ink') {
      const row = { ui_badge_ink: uiBadgeInk }
      return route.fulfill({ json: single ? row : [row] })
    }
    if (resource === 'user_profiles' && request.method() === 'GET' && url.searchParams.get('select') === 'ui_tour_state') {
      const row = { ui_tour_state: tourState }
      return route.fulfill({ json: single ? row : [row] })
    }

    if (
      demoMode !== undefined &&
      resource === 'user_profiles' &&
      request.method() === 'GET' &&
      url.searchParams.get('select') === 'ui_demo_mode,is_demo_user'
    ) {
      const row = { ui_demo_mode: demoMode, is_demo_user: false }
      return route.fulfill({ json: single ? row : [row] })
    }

    const reply = respond?.({
      method: request.method(),
      resource,
      rpc: pathname.includes('/rpc/'),
      url: new URL(request.url()),
      single,
      body: request.postData(),
    })
    if (reply) return route.fulfill({ status: reply.status ?? 200, json: reply.json, headers: reply.headers })

    if (request.method() !== 'GET' && !pathname.includes('/rpc/')) {
      return route.fulfill({ status: 201, json: single ? {} : [] })
    }
    let body: unknown = resource in rows ? rows[resource] : resource === 'user_roles' ? roles.map((role) => ({ role })) : []
    if (single) body = Array.isArray(body) ? (body[0] ?? null) : body
    return route.fulfill({ json: body })
  })
}
