/**
 * Saved views (0128): a list page as the person set it up — its search and its
 * tabs — under a name of their own. Pure; the row they live in is
 * tci.user_profiles.ui_saved_views, read and written by savedViewsApi.ts.
 */

export interface SavedView {
  id: string
  name: string
  /** The page: /limits, /portal/claims. */
  path: string
  /** Its query string, without the leading «?». */
  search: string
}

/** The bounds of the check in 0128. */
export const MAX_VIEWS = 60
export const MAX_VIEW_NAME = 60
const PATH = /^\/[a-z0-9/_-]{0,120}$/

/** Parameters that open one object or start one action: they belong to a
 * link, not to a view of the list. */
const PASSING = new Set(['open', 'item', 'focus', 'action', 'import', 'request', 'entity', 'statement', 'instalments', 'anchor', 'decision', 'new'])

/** The part of an address that is a view of the list, in one order. */
export function viewOf(search: string): string {
  const kept = [...new URLSearchParams(search)].filter(([k, v]) => !PASSING.has(k) && v.trim() !== '')
  const out = new URLSearchParams()
  for (const [k, v] of kept.sort(([a], [b]) => a.localeCompare(b)))
    // a search is kept as finished conditions, so opened again it reads as chips
    out.append(k, k === 'q' ? `${v.replace(/[,\s]+$/, '')},` : v)
  if (out.get('q') === ',') out.delete('q')
  return out.toString()
}

/** Whatever the column holds, only well-formed views come out. */
export function parseViews(value: unknown): SavedView[] {
  if (!Array.isArray(value)) return []
  return value.filter(
    (v): v is SavedView =>
      typeof v === 'object' &&
      v !== null &&
      ['id', 'name', 'path', 'search'].every((k) => typeof (v as Record<string, unknown>)[k] === 'string') &&
      PATH.test((v as SavedView).path),
  )
}

export function viewsFor(views: readonly SavedView[], path: string): SavedView[] {
  return views.filter((v) => v.path === path).sort((a, b) => a.name.localeCompare(b.name))
}

/** Saving under a name the page already has replaces that view. */
export function withView(views: readonly SavedView[], view: SavedView): SavedView[] {
  const name = view.name.trim().slice(0, MAX_VIEW_NAME)
  const same = (v: SavedView) => v.path === view.path && v.name.toLocaleLowerCase() === name.toLocaleLowerCase()
  return [...views.filter((v) => !same(v)), { ...view, name }]
}

export function mayAdd(views: readonly SavedView[], path: string, name: string): boolean {
  return PATH.test(path) && name.trim() !== '' && withView(views, { id: '', name, path, search: '' }).length <= MAX_VIEWS
}
