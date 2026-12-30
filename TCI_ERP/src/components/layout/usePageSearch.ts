/** The page half of the one search (pageSearchContext.tsx). */

import { useCallback, useContext, useEffect, useMemo } from 'react'

import { put, useUrlParams } from '../../lib/urlParams'
import { parseTerms } from '../../lib/pageSearch'
import { PageSearchContext } from './pageSearchState'

/** The page being filtered (for the top bar). */
export function usePageSearchScope(): string | null {
  return useContext(PageSearchContext).scope
}

/** For a list page: register as the search's scope and read what was typed. */
export function usePageSearch(scope: string): {
  query: string
  terms: string[]
  /** Replace (or with '' clear) what was typed. */
  setQuery: (next: string) => void
} {
  const { setScope } = useContext(PageSearchContext)
  useEffect(() => {
    setScope(scope)
    return () => setScope(null)
  }, [scope, setScope])
  const [params, editParams] = useUrlParams()
  const query = params.get('q') ?? ''
  const terms = useMemo(() => parseTerms(query), [query])
  const setQuery = useCallback(
    (next: string) => editParams((p) => put(p, 'q', next)),
    [editParams],
  )
  return { query, terms, setQuery }
}
