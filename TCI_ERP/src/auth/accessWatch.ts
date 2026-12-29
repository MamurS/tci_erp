/** Noticing that access has ended (0146). The database closes at once when
 * admin ends a session or disables the account, and an open window would only
 * go empty: reads return nothing, writes are refused. So the window asks —
 * when a request is refused, when the person comes back to it, and once a
 * minute while it is in view — and says so on the sign-in page. */

const REFUSED = 'tci:refused'
export const WATCH_MS = 60_000

/** Any failed query or write passes here (main.tsx); a permission refusal is
 * the first sign of ended access. */
export function noteRefusal(error: unknown): void {
  if (error && typeof error === 'object' && (error as { code?: unknown }).code === '42501')
    window.dispatchEvent(new Event(REFUSED))
}

/** Calls `check` on each occasion above; one at a time. Returns the stop. */
export function watchAccess(check: () => Promise<void>): () => void {
  let busy = false
  const ask = () => {
    if (busy || document.visibilityState === 'hidden') return
    busy = true
    void check().finally(() => {
      busy = false
    })
  }
  const timer = window.setInterval(ask, WATCH_MS)
  window.addEventListener(REFUSED, ask)
  document.addEventListener('visibilitychange', ask)
  return () => {
    window.clearInterval(timer)
    window.removeEventListener(REFUSED, ask)
    document.removeEventListener('visibilitychange', ask)
  }
}
