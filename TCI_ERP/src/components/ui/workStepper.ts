/** Which items of a queue surround the open one. Pure, tested. */

/** `was`: the item's place before it left the queue — what followed it has
 * moved into that place; past the end, the queue starts over. */
export function stepperState<T extends { id: string }>(
  items: readonly T[],
  current: string,
  was: number | null,
): { index: number | null; prev: T | null; next: T | null } {
  const at = items.findIndex((i) => i.id === current)
  if (at >= 0) return { index: at, prev: items[at - 1] ?? null, next: items[at + 1] ?? null }
  if (was === null) return { index: null, prev: null, next: null }
  return { index: null, prev: null, next: items[was] ?? items[0] ?? null }
}
