import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'

/**
 * A `t` bound to a language other than the UI's (the printed report is
 * produced in the language picked for it). en / uz are loaded on demand,
 * so `ready` is false until that language's bundle has arrived.
 *
 * The STORE says so, not loadLanguages(): asked twice for one language, the
 * second promise resolves at once while the first is still loading, and a
 * document in English came out in Russian.
 */
export function useFixedT(language: string): { t: TFunction; ready: boolean } {
  const { i18n } = useTranslation()
  const subscribe = useCallback(
    (changed: () => void) => {
      i18n.store.on('added', changed)
      return () => i18n.store.off('added', changed)
    },
    [i18n],
  )
  const ready = useSyncExternalStore(subscribe, () =>
    i18n.hasResourceBundle(language, 'translation'),
  )
  useEffect(() => {
    if (!ready) void i18n.loadLanguages(language)
  }, [i18n, language, ready])

  // A new function once the strings are there, for whoever memoises on it.
  const t = useMemo(() => (void ready, i18n.getFixedT(language)), [i18n, language, ready])
  return { t, ready }
}
