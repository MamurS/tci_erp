/** «Мои виды»: the list as the person set it up, kept under a name and opened
 * again in one press. Sits at the end of the page search (FilterField). */

import { useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Bookmark, Check, X } from 'lucide-react'

import { Button, Input } from '../ui'
import { Portal } from '../ui/Overlay'
import { anchoredStyle, remToPx, useAnchoredPlacement, useDismiss, useLayerZ } from '../ui/overlayHooks'
import { splitQuery } from '../../lib/pageSearch'
import { MAX_VIEW_NAME, mayAdd, viewOf, viewsFor, withView } from './savedViews'
import { useSavedViews } from './savedViewsApi'

export function SavedViewsMenu() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  const { available, views, save } = useSavedViews()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const anchor = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const zIndex = useLayerZ('dropdown')
  const place = useAnchoredPlacement(anchor, open, { align: 'end', width: remToPx(22) })
  useDismiss(open, [anchor, panel], () => setOpen(false))

  const here = useMemo(() => viewsFor(views, pathname), [views, pathname])
  const current = viewOf(search)
  const active = here.find((v) => v.search === current)
  if (!available) return null

  const toggle = () => {
    if (!open) {
      const { chips, rest } = splitQuery(new URLSearchParams(search).get('q') ?? '')
      setName([...chips, rest.trim()].filter(Boolean).join(', ').slice(0, MAX_VIEW_NAME))
    }
    setOpen(!open)
  }
  const add = () => {
    if (!current || !mayAdd(views, pathname, name)) return
    save.mutate(withView(views, { id: crypto.randomUUID(), name, path: pathname, search: current }))
    setOpen(false)
  }

  return (
    <>
      <button
        ref={anchor}
        type="button"
        data-saved-views
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={t('search.views.title')}
        title={active ? active.name : t('search.views.title')}
        onClick={toggle}
        className={`flex size-8 shrink-0 items-center justify-center rounded-full hover:bg-slate-100 hover:text-slate-800 ${active ? 'text-accent-700' : 'text-slate-500'}`}
      >
        <Bookmark className={`size-4 ${active ? 'fill-current' : ''}`} />
      </button>
      {open && place && (
        <Portal layer="dropdown">
          <div
            ref={panel}
            role="dialog"
            aria-label={t('search.views.title')}
            data-overlay="popover"
            style={anchoredStyle(place, zIndex)}
            className="animate-fade-in scrollbar-thin overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-pop"
          >
            <p className="mb-2 text-small font-semibold text-slate-800">{t('search.views.title')}</p>
            {here.length === 0 ? (
              <p className="text-small text-slate-600">{t('search.views.empty')}</p>
            ) : (
              <ul className="-mx-2 flex flex-col">
                {here.map((v) => (
                  <li key={v.id} className="flex items-center rounded-lg hover:bg-slate-50">
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false)
                        void navigate(`${v.path}?${v.search}`)
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2 px-2 py-2 text-left text-body text-slate-800"
                    >
                      <Check aria-hidden className={`size-4 shrink-0 text-accent-700 ${v === active ? '' : 'invisible'}`} />
                      <span className="min-w-0 wrap-anywhere">{v.name}</span>
                    </button>
                    <button
                      type="button"
                      aria-label={t('search.views.remove', { name: v.name })}
                      title={t('search.views.remove', { name: v.name })}
                      onClick={() => save.mutate(views.filter((x) => x.id !== v.id))}
                      className="mr-1 flex size-8 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                    >
                      <X className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {!active && current && (
              <form
                className="mt-3 flex items-end gap-2 border-t border-slate-200 pt-3"
                onSubmit={(e) => {
                  e.preventDefault()
                  add()
                }}
              >
                <Input
                  value={name}
                  maxLength={MAX_VIEW_NAME}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t('search.views.name')}
                  aria-label={t('search.views.name')}
                />
                <Button type="submit" disabled={!mayAdd(views, pathname, name)}>
                  {t('search.views.save')}
                </Button>
              </form>
            )}
            {save.isError && <p className="mt-2 text-small text-neg-500">{t('search.views.failed')}</p>}
          </div>
        </Portal>
      )}
    </>
  )
}
