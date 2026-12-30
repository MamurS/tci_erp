/**
 * A page's files that did not load, and how they are fetched again.
 *
 * The browser keeps a file under its content-hashed name. While a deploy is
 * spreading, a new name may be asked for before the file is there, and what
 * came back instead is kept under that name: reloading then breaks in the same
 * way every time (30 December 2026). Asking again past the browser's cache
 * replaces the bad copy; the page has to start anew, because a module that
 * failed once is not tried twice.
 */

import { CURRENT_BUILD } from './appVersion'

const HEALED_KEY = 'tci-erp-files-refetched'

/** A file of the app did not load — not an error inside a screen. */
export function isLoadFailure(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return /dynamically imported module|importing a module script failed|unable to preload css/i.test(message)
}

/** The app's own files this tab has asked for, and the one the error names. */
export function filesToRefetch(asked: readonly string[], error: unknown, origin: string): string[] {
  const named = /https?:\/\/[^\s'"]+/.exec(error instanceof Error ? error.message : String(error))?.[0]
  return [...new Set([...asked, ...(named ? [named] : [])])].filter((url) => {
    try {
      const { origin: from, pathname } = new URL(url)
      return from === origin && /\.(js|css|tsx?|mjs)$/.test(pathname)
    } catch {
      return false
    }
  })
}

/** Fetches the files past the cache and starts the page anew. */
export async function refetchAndReload(error: unknown): Promise<void> {
  const asked = performance.getEntriesByType('resource').map((r) => r.name)
  await Promise.allSettled(
    filesToRefetch(asked, error, window.location.origin).map(async (url) => (await fetch(url, { cache: 'reload' })).blob()),
  )
  window.location.reload()
}

/** The same by itself, once per build and tab, so it never loops: true when
 * the page is about to start anew. */
export async function healOnce(error: unknown): Promise<boolean> {
  if (!isLoadFailure(error)) return false
  try {
    if (window.sessionStorage.getItem(HEALED_KEY) === CURRENT_BUILD) return false
    window.sessionStorage.setItem(HEALED_KEY, CURRENT_BUILD)
  } catch {
    return false
  }
  await refetchAndReload(error)
  return true
}
