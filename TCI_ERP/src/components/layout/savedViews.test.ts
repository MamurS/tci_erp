import { describe, expect, it } from 'vitest'

import MIGRATION from '../../../supabase/migrations/0128_lists_and_views.sql?raw'
import { MAX_VIEWS, mayAdd, parseViews, viewOf, viewsFor, withView } from './savedViews'
import type { SavedView } from './savedViews'

const view = (over: Partial<SavedView> = {}): SavedView => ({ id: 'a', name: 'Мои', path: '/limits', search: 'q=UZ%2C', ...over })

describe('a saved view', () => {
  it('keeps the search and the tabs, in one order, as finished conditions', () => {
    expect(viewOf('?view=queue&q=Samarkand, UZ')).toBe(viewOf('?q=Samarkand, UZ,&view=queue'))
    expect(new URLSearchParams(viewOf('?q=Samarkand, UZ')).get('q')).toBe('Samarkand, UZ,')
  })

  it('leaves out what opens one object, and empty values', () => {
    expect(viewOf('?view=queue&item=42&focus=decision&q=')).toBe('view=queue')
    expect(viewOf('?q=,')).toBe('')
    expect(viewOf('')).toBe('')
  })

  it('belongs to its page and is replaced under the same name', () => {
    const views = [view(), view({ id: 'b', path: '/claims' })]
    expect(viewsFor(views, '/limits').map((v) => v.id)).toEqual(['a'])
    const next = withView(views, view({ id: 'c', name: ' мои ', search: 'q=KZ%2C' }))
    expect(viewsFor(next, '/limits')).toEqual([view({ id: 'c', name: 'мои', search: 'q=KZ%2C' })])
    expect(viewsFor(next, '/claims')).toHaveLength(1)
  })

  it('takes only well-formed rows from the database', () => {
    expect(parseViews(null)).toEqual([])
    expect(parseViews([view(), 1, { id: 'x' }, view({ path: 'https://evil' })])).toEqual([view()])
  })

  it('stays inside the bounds the database checks', () => {
    expect(MIGRATION).toContain(`jsonb_array_length(ui_saved_views) <= ${MAX_VIEWS}`)
    expect(MIGRATION).toContain('like_regex "^/[a-z0-9/_-]{0,120}$"')
    const full = Array.from({ length: MAX_VIEWS }, (_, i) => view({ id: String(i), name: `v${i}` }))
    expect(mayAdd(full, '/limits', 'one more')).toBe(false)
    expect(mayAdd(full, '/limits', 'v1')).toBe(true)
    expect(mayAdd([], '/limits', '  ')).toBe(false)
  })
})
