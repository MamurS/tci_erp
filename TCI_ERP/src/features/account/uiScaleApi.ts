/** The person's zoom and text size per screen (0156,
 * tci.user_profiles.ui_screens), colour theme and light / dark mode (0082) on the server: read once a session exists, written by the
 * pickers. The values are APPLIED through lib/uiScale.ts, which also caches
 * them for the next first paint. */

import { useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { useAuth } from '../../auth/AuthContext'
import { currentScreenKey, parseScreenSizes, pinUiScale, screenSizes, setScreenSizes, withChoice } from '../../lib/uiScale'
import type { ScreenSizes, UiScale, UiTextScale } from '../../lib/uiScale'
import {
  pinPaperColours,
  setUiBadgeInk,
  setUiEyeCare,
  setUiMode,
  setUiTheme,
  uiBadgeInkOrDefault,
  uiEyeCareOrDefault,
  uiModeOrDefault,
  uiThemeOrDefault,
} from '../../lib/uiTheme'
import type { UiBadgeInk, UiEyeCare, UiMode, UiTheme } from '../../lib/uiTheme'
import { tci } from '../../lib/supabase'

const key = (userId: string) => ['ui-screens', userId] as const

async function readScreens(userId: string): Promise<ScreenSizes> {
  const { data, error } = await tci().from('user_profiles').select('ui_screens').eq('user_id', userId).maybeSingle()
  if (error) throw error
  return parseScreenSizes((data as { ui_screens: unknown } | null)?.ui_screens)
}

/** Mounted once under the auth provider: applies the server's choices. A
 * database without the column yet leaves the sizes automatic. */
export function useUiScreensSync() {
  const { session } = useAuth()
  const userId = session?.user.id ?? null
  const query = useQuery({
    queryKey: key(userId ?? ''),
    enabled: Boolean(userId),
    staleTime: Infinity,
    retry: false,
    queryFn: () => readScreens(userId!),
  })
  useEffect(() => {
    if (query.isSuccess) setScreenSizes(query.data)
  }, [query.isSuccess, query.data])
}

/** Applies at once on this screen; saves for the person, over what their
 * other devices have saved meanwhile. A refused save keeps the size on this
 * device only (the next sign-in shows the server's again). null = automatic. */
export function useSaveScreenSizes() {
  const { session } = useAuth()
  const userId = session?.user.id ?? null
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: ['ui-screens', 'save'],
    scope: { id: 'ui-screens' },
    mutationFn: async (change: { scale?: UiScale | null; text?: UiTextScale | null }) => {
      const screen = currentScreenKey()
      setScreenSizes(withChoice(screenSizes(), screen, change))
      if (!userId) return null
      const next = withChoice(await readScreens(userId), screen, change)
      const { error } = await tci().from('user_profiles').update({ ui_screens: next }).eq('user_id', userId)
      if (error) throw error
      return next
    },
    onSuccess: (next) => {
      if (userId && next) queryClient.setQueryData(key(userId), next)
    },
  })
}

/** Print routes: the page is laid out at 100 %, in the house colours
 * (default theme, light), while it is open — paper is the same whatever the
 * screen uses. */
export function usePrintScale() {
  useEffect(() => {
    pinUiScale(100)
    pinPaperColours(true)
    return () => {
      pinUiScale(null)
      pinPaperColours(false)
    }
  }, [])
}

// ---------------------------------------------------------------------------
// The colour theme and light / dark mode (0082, ui_theme / ui_mode). Their own
// query, as the sizes: a database without the columns leaves the
// default (blue, light) and the sizes untouched.
// ---------------------------------------------------------------------------

const themeKey = (userId: string) => ['ui-theme', userId] as const

interface ThemeRow {
  ui_theme: string | null
  ui_mode: string | null
}

/** Mounted once under the auth provider: applies the server's choice. */
export function useUiThemeSync() {
  const { session } = useAuth()
  const userId = session?.user.id ?? null
  const query = useQuery({
    queryKey: themeKey(userId ?? ''),
    enabled: Boolean(userId),
    staleTime: Infinity,
    retry: false,
    queryFn: async (): Promise<ThemeRow | null> => {
      const { data, error } = await tci()
        .from('user_profiles')
        .select('ui_theme, ui_mode')
        .eq('user_id', userId!)
        .maybeSingle()
      if (error) throw error
      return (data as ThemeRow | null) ?? null
    },
  })
  useEffect(() => {
    if (!query.isSuccess) return
    setUiTheme(uiThemeOrDefault(query.data?.ui_theme))
    setUiMode(uiModeOrDefault(query.data?.ui_mode))
  }, [query.isSuccess, query.data])
}

/** Applies at once; saves for the person, as the sizes do. */
export function useSaveUiTheme() {
  const { session } = useAuth()
  const userId = session?.user.id ?? null
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: ['ui-theme', 'save'],
    mutationFn: async (change: { theme?: UiTheme; mode?: UiMode }) => {
      if (change.theme) setUiTheme(change.theme)
      if (change.mode) setUiMode(change.mode)
      if (!userId) return
      const patch: Partial<ThemeRow> = {}
      if (change.theme) patch.ui_theme = change.theme
      if (change.mode) patch.ui_mode = change.mode
      const { error } = await tci().from('user_profiles').update(patch).eq('user_id', userId)
      if (error) throw error
    },
    onSuccess: (_data, change) => {
      if (!userId) return
      queryClient.setQueryData<ThemeRow | null>(themeKey(userId), (old) => ({
        ui_theme: change.theme ?? old?.ui_theme ?? null,
        ui_mode: change.mode ?? old?.ui_mode ?? null,
      }))
    },
  })
}

// ---------------------------------------------------------------------------
// The text on coloured badges (0089, ui_badge_ink). Its own query, as the
// theme: a database without the column leaves the default (white).
// ---------------------------------------------------------------------------

const badgeInkKey = (userId: string) => ['ui-badge-ink', userId] as const

/** Mounted once under the auth provider: applies the server's choice. */
export function useUiBadgeInkSync() {
  const { session } = useAuth()
  const userId = session?.user.id ?? null
  const query = useQuery({
    queryKey: badgeInkKey(userId ?? ''),
    enabled: Boolean(userId),
    staleTime: Infinity,
    retry: false,
    queryFn: async (): Promise<{ ui_badge_ink: string | null } | null> => {
      const { data, error } = await tci()
        .from('user_profiles')
        .select('ui_badge_ink')
        .eq('user_id', userId!)
        .maybeSingle()
      if (error) throw error
      return (data as { ui_badge_ink: string | null } | null) ?? null
    },
  })
  useEffect(() => {
    if (!query.isSuccess) return
    setUiBadgeInk(uiBadgeInkOrDefault(query.data?.ui_badge_ink))
  }, [query.isSuccess, query.data])
}

/** Applies at once; saves for the person. */
export function useSaveUiBadgeInk() {
  const { session } = useAuth()
  const userId = session?.user.id ?? null
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: ['ui-badge-ink', 'save'],
    mutationFn: async (ink: UiBadgeInk) => {
      setUiBadgeInk(ink)
      if (!userId) return
      const { error } = await tci().from('user_profiles').update({ ui_badge_ink: ink }).eq('user_id', userId)
      if (error) throw error
    },
    onSuccess: (_data, ink) => {
      if (userId) queryClient.setQueryData(badgeInkKey(userId), { ui_badge_ink: ink })
    },
  })
}

// ---------------------------------------------------------------------------
// Eye care (0108, ui_eye_care). Its own query, as the
// theme: a database without the column leaves the default (off).
// ---------------------------------------------------------------------------

const eyeCareKey = (userId: string) => ['ui-eye-care', userId] as const

/** Mounted once under the auth provider: applies the server's choice. */
export function useUiEyeCareSync() {
  const { session } = useAuth()
  const userId = session?.user.id ?? null
  const query = useQuery({
    queryKey: eyeCareKey(userId ?? ''),
    enabled: Boolean(userId),
    staleTime: Infinity,
    retry: false,
    queryFn: async (): Promise<{ ui_eye_care: string | null } | null> => {
      const { data, error } = await tci()
        .from('user_profiles')
        .select('ui_eye_care')
        .eq('user_id', userId!)
        .maybeSingle()
      if (error) throw error
      return (data as { ui_eye_care: string | null } | null) ?? null
    },
  })
  useEffect(() => {
    if (!query.isSuccess) return
    setUiEyeCare(uiEyeCareOrDefault(query.data?.ui_eye_care))
  }, [query.isSuccess, query.data])
}

/** Applies at once; saves for the person. */
export function useSaveUiEyeCare() {
  const { session } = useAuth()
  const userId = session?.user.id ?? null
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: ['ui-eye-care', 'save'],
    mutationFn: async (choice: UiEyeCare) => {
      setUiEyeCare(choice)
      if (!userId) return
      const { error } = await tci().from('user_profiles').update({ ui_eye_care: choice }).eq('user_id', userId)
      if (error) throw error
    },
    onSuccess: (_data, choice) => {
      if (userId) queryClient.setQueryData(eyeCareKey(userId), { ui_eye_care: choice })
    },
  })
}
