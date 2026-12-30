/**
 * Changing one parameter of the address and keeping the rest.
 *
 * The router's own copy of the address (`params`, and the `prev` of its
 * functional form) is the last RENDER's. A second filter pressed before that
 * render — two quick presses, a slow computer — would be written over the first
 * one's old value and undo it. So a change always starts from the address bar.
 */

import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'

/** Change, set or remove parameters in place. */
export type EditParams = (edit: (params: URLSearchParams) => void) => void

/** The query `search` with the change made. */
export function edited(search: string, edit: (params: URLSearchParams) => void): URLSearchParams {
  const params = new URLSearchParams(search)
  edit(params)
  return params
}

/** Set a parameter, or remove it when there is nothing to say. */
export function put(params: URLSearchParams, key: string, value: string | null | undefined): void {
  if (value) params.set(key, value)
  else params.delete(key)
}

/** The parameters as rendered, and how to change them. The history keeps one
 * entry for the page: a filter is not a step to go back over. */
export function useUrlParams(): [URLSearchParams, EditParams] {
  const [params, setParams] = useSearchParams()
  const edit = useCallback<EditParams>(
    (change) => setParams(edited(window.location.search, change), { replace: true }),
    [setParams],
  )
  return [params, edit]
}
