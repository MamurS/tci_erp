/**
 * The views of «Управление данными» (?view=): the desk's work, and the data
 * freshness list. The whole section belongs to information managers and admins (navigation.ts).
 */

export const DATA_VIEWS = ['queue', 'freshness'] as const
export type DataView = (typeof DATA_VIEWS)[number]

/** An unknown view falls back to the queue — the buyers clients proposed
 * (?view=proposals until 2026-12) are part of it. */
export function parseDataView(value: string | null | undefined): DataView {
  return (DATA_VIEWS as readonly string[]).includes(value ?? '') ? (value as DataView) : 'queue'
}
