/** When somebody last worked in this browser. Shared by its tabs, so work in
 * one keeps the others open, and it survives a closed window. */

const KEY = 'tci-erp-last-work'
let memory = 0

export function lastWork(): number {
  try {
    const stored = Number(window.localStorage.getItem(KEY))
    if (Number.isFinite(stored) && stored > 0) return Math.max(memory, Math.min(stored, Date.now()))
  } catch {
    // storage may be unavailable; this tab then keeps its own time
  }
  return memory
}

export function markWork(now = Date.now()): void {
  memory = now
  try {
    window.localStorage.setItem(KEY, String(now))
  } catch {
    // as above
  }
}
