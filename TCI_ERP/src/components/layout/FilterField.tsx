/**
 * The search pill of the top bar and of the portal's lists: the finished
 * conditions as chips that come off one by one, the field for the next, and
 * whatever the page puts at its end. A field too narrow for chips (a phone)
 * shows the whole query as text.
 */

import { useEffect, useRef, useState } from 'react'
import type { InputHTMLAttributes, KeyboardEvent, ReactNode, Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { Search, X } from 'lucide-react'

import { joinQuery, splitQuery, withoutChip } from '../../lib/pageSearch'
import { remToPx } from '../ui/overlayHooks'

const CHIPS_FROM_REM = 26

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'onKeyDown'> {
  query: string
  onQuery: (next: string) => void
  /** Show conditions as chips (a page that is filtered by them). */
  chips: boolean
  /** `now` is the query as typed: the URL's may be a letter behind. */
  onKeyDown?: (e: KeyboardEvent<HTMLInputElement>, now: string) => void
  inputRef: React.RefObject<HTMLInputElement | null>
  fieldRef?: Ref<HTMLDivElement>
  end?: ReactNode
}

export function FilterField({ query: given, onQuery: tell, chips, inputRef, fieldRef, end, className = '', placeholder, onKeyDown, ...rest }: Props) {
  const { t } = useTranslation()
  // The query lives in the URL, and the router answers a moment later: what is
  // typed is shown from here, or fast typing would lose letters.
  const [query, setQuery] = useState(given)
  const sent = useRef<string[]>([])
  useEffect(() => {
    const at = sent.current.indexOf(given)
    if (at >= 0) sent.current.splice(0, at + 1)
    else {
      sent.current = []
      setQuery(given)
    }
  }, [given])
  const onQuery = (next: string) => {
    if (next === query) return
    sent.current.push(next)
    setQuery(next)
    tell(next)
  }
  const box = useRef<HTMLDivElement>(null)
  const strip = useRef<HTMLUListElement>(null)
  const [roomy, setRoomy] = useState(false)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => setRoomy(el.clientWidth >= remToPx(CHIPS_FROM_REM))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const parts = chips && roomy ? splitQuery(query) : { chips: [], rest: query }
  const count = parts.chips.length
  // the newest condition is the one in view
  useEffect(() => {
    if (strip.current) strip.current.scrollLeft = strip.current.scrollWidth
  }, [count])

  return (
    <div ref={fieldRef} className={`min-w-0 ${className}`}>
      <div
        ref={box}
        className="flex h-11 w-full min-w-0 items-center gap-2 rounded-full border border-slate-200 bg-white pr-2 pl-4 shadow-sm transition-shadow focus-within:border-accent-500 focus-within:shadow-md hover:shadow-md"
        onMouseDown={(e) => {
          if (e.target !== e.currentTarget) return
          e.preventDefault()
          inputRef.current?.focus()
        }}
      >
        <Search aria-hidden className="pointer-events-none size-[1.125rem] shrink-0 text-slate-500" />
        {count > 0 && (
          <ul ref={strip} data-search-chips aria-label={t('search.conditions')} className="scrollbar-none flex max-w-[65%] shrink-0 items-center gap-1 overflow-x-auto">
            {parts.chips.map((chip, i) => (
              <li key={`${chip}-${i}`} className="flex h-8 shrink-0 items-center gap-1 rounded-full bg-accent-100 pr-1 pl-3 text-small text-accent-900">
                <span className="max-w-60 truncate" title={chip}>
                  {chip}
                </span>
                <button
                  type="button"
                  aria-label={t('search.removeCondition', { term: chip })}
                  title={t('search.removeCondition', { term: chip })}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onQuery(withoutChip(query, i))
                    inputRef.current?.focus()
                  }}
                  className="flex size-6 items-center justify-center rounded-full hover:bg-accent-200"
                >
                  <X className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <input
          ref={inputRef}
          type="search"
          value={parts.rest}
          placeholder={count ? t('search.addCondition') : placeholder}
          onChange={(e) => onQuery(count ? joinQuery({ chips: parts.chips, rest: '' }) + (e.target.value ? ` ${e.target.value.trimStart()}` : '') : e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Backspace' && count && !parts.rest) {
              e.preventDefault()
              onQuery(withoutChip(query, count - 1))
              return
            }
            onKeyDown?.(e, query)
          }}
          className="h-full min-w-16 flex-1 text-ellipsis bg-transparent text-body text-slate-800 outline-none placeholder:text-slate-500 [&::-webkit-search-cancel-button]:appearance-none"
          {...rest}
        />
        {query && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onQuery('')
              inputRef.current?.focus()
            }}
            aria-label={t('search.clear')}
            title={t('search.clear')}
            className="flex size-8 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            <X className="size-4" />
          </button>
        )}
        {end}
      </div>
    </div>
  )
}
