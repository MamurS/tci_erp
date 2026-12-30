/**
 * Choosing by pressing, not by opening a list (forms 2.0):
 *
 * - ChoiceCards — a few alternatives that differ in consequence: each a card
 *   with its mark, its name and one line on what it means;
 * - Chips — one of a dozen short answers, all in view;
 * - GradeRail — the rating scale itself, A1 … D in the scale's own colours,
 *   one press per grade.
 *
 * All three are native radio groups (arrow keys move, a screen reader says
 * «3 of 7»); the drawn control is the label. A list (`Select`) stays for long
 * or open-ended sets.
 */

import { useId } from 'react'
import type { ReactNode } from 'react'

import { gradeBadgeTone, gradeSolid } from './gradeTone'

type ChoiceTone = 'accent' | 'success' | 'warning' | 'danger'

export interface Choice<K extends string> {
  key: K
  title: string
  description?: ReactNode
  icon?: ReactNode
  tone?: ChoiceTone
  disabled?: boolean
  /** Why it is disabled, on hover. */
  reason?: string
}

const CARD_ON: Record<ChoiceTone, string> = {
  accent: 'has-checked:border-accent-600 has-checked:bg-accent-50 has-checked:ring-accent-600',
  success: 'has-checked:border-success-600 has-checked:bg-success-50 has-checked:ring-success-600',
  warning: 'has-checked:border-warning-600 has-checked:bg-warning-50 has-checked:ring-warning-600',
  danger: 'has-checked:border-danger-600 has-checked:bg-danger-50 has-checked:ring-danger-600',
}
const CARD_ICON: Record<ChoiceTone, string> = {
  accent: 'bg-accent-50 text-accent-700',
  success: 'bg-success-50 text-success-700',
  warning: 'bg-warning-50 text-warning-700',
  danger: 'bg-danger-50 text-danger-700',
}

const COLUMNS = {
  1: 'grid-cols-1',
  2: 'grid-cols-1 sm:grid-cols-2',
  3: 'grid-cols-1 sm:grid-cols-3',
} as const

export function ChoiceCards<K extends string>({
  value,
  options,
  onChange,
  label,
  columns = 3,
}: {
  value: K | null
  options: readonly Choice<K>[]
  onChange: (key: K) => void
  /** Names the group for a screen reader. */
  label: string
  columns?: keyof typeof COLUMNS
}) {
  const name = useId()
  return (
    <div role="radiogroup" aria-label={label} className={`grid gap-3 ${COLUMNS[columns]}`}>
      {options.map((o) => {
        const tone = o.tone ?? 'accent'
        return (
          <label
            key={o.key}
            title={o.disabled ? o.reason : undefined}
            className={`relative flex min-w-0 gap-3 rounded-xl border border-slate-200 bg-white p-3 transition-[border-color,background-color,box-shadow] has-checked:ring-1 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent-500 ${
              o.disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:border-slate-400 hover:shadow-sm'
            } ${CARD_ON[tone]}`}
          >
            <input
              type="radio"
              className="sr-only"
              name={name}
              value={o.key}
              checked={value === o.key}
              disabled={o.disabled}
              onChange={() => onChange(o.key)}
            />
            {o.icon && (
              <span
                aria-hidden
                className={`flex size-9 shrink-0 items-center justify-center rounded-lg [&_svg]:size-5 ${CARD_ICON[tone]}`}
              >
                {o.icon}
              </span>
            )}
            <span className={`flex min-w-0 flex-col ${o.description ? '' : 'justify-center'}`}>
              <span className="text-body font-semibold text-slate-800">{o.title}</span>
              {o.description && <span className="text-caption text-slate-600">{o.description}</span>}
            </span>
          </label>
        )
      })}
    </div>
  )
}

export type ChipTone = 'neutral' | 'success' | 'danger'

const CHIP: Record<ChipTone, string> = {
  neutral: 'has-checked:border-accent-600 has-checked:bg-accent-600 has-checked:text-white',
  success:
    'has-checked:border-success-700 has-checked:bg-success-700 has-checked:text-white',
  danger: 'has-checked:border-danger-700 has-checked:bg-danger-700 has-checked:text-white',
}

export interface Chip<K extends string> {
  key: K
  label: ReactNode
  tone?: ChipTone
  disabled?: boolean
}

/** One of several short answers. `name` ties several rows into ONE choice
 * (reasons grouped as strengths and weaknesses). */
export function Chips<K extends string>({
  value,
  options,
  onChange,
  label,
  name,
}: {
  value: K | null
  options: readonly Chip<K>[]
  onChange: (key: K) => void
  label: string
  name?: string
}) {
  const own = useId()
  return (
    <div role="radiogroup" aria-label={label} className="flex min-w-0 flex-wrap gap-2">
      {options.map((o) => (
        <label
          key={o.key}
          className={`relative inline-flex min-h-8 max-w-full items-center rounded-full border border-slate-300 bg-white px-3 py-1 text-small font-medium text-slate-700 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent-500 ${
            o.disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:border-slate-500'
          } ${CHIP[o.tone ?? 'neutral']}`}
        >
          <input
            type="radio"
            className="sr-only"
            name={name ?? own}
            value={o.key}
            checked={value === o.key}
            disabled={o.disabled}
            onChange={() => onChange(o.key)}
          />
          {o.label}
        </label>
      ))}
    </div>
  )
}

/** The rating scale as a control. `marked` draws a dot in the corner of one grade (the
 * engine's, or the weighted one) — a suggestion, never a choice. */
export function GradeRail({
  value,
  codes,
  onChange,
  label,
  marked,
  markedLabel,
  allowed,
  nameOf,
  intervals,
}: {
  value: string | null
  codes: readonly string[]
  onChange: (code: string) => void
  label: string
  marked?: string | null
  markedLabel?: string
  allowed?: (code: string) => boolean
  /** «B1 — Good», said on hover and to a screen reader. */
  nameOf: (code: string) => string
  /** The scores each grade covers («38–46»), under its code. */
  intervals?: Record<string, string>
}) {
  const name = useId()
  return (
    <div role="radiogroup" aria-label={label} className={intervals ? 'grid min-w-0 grid-cols-5 gap-1' : 'grid min-w-0 grid-cols-5 gap-1 sm:grid-cols-10'} data-grade-rail>
      {codes.map((code) => {
        const on = value === code
        const off = allowed ? !allowed(code) : false
        const suggested = marked === code
        return (
          <label
            key={code}
            title={suggested && markedLabel ? `${nameOf(code)} · ${markedLabel}` : nameOf(code)}
            className={`relative flex min-w-0 flex-1 ${off ? 'cursor-not-allowed opacity-40' : 'group cursor-pointer'}`}
          >
            <input
              type="radio"
              className="peer sr-only"
              name={name}
              value={code}
              aria-label={nameOf(code)}
              checked={on}
              disabled={off}
              onChange={() => onChange(code)}
            />
            <span
              className={`relative flex w-full ${intervals ? 'h-12' : 'h-10'} flex-col items-center justify-center overflow-hidden rounded-lg text-body font-semibold ring-1 transition-colors ring-inset peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent-500 ${
                on
                  ? `${gradeBadgeTone(code)} outline-2 outline-offset-1 outline-slate-900`
                  : `bg-white text-slate-700 ring-slate-300 ${off ? '' : 'group-hover:bg-slate-50 group-hover:text-slate-800 group-hover:ring-slate-500'}`
              }`}
            >
              {code}
              {intervals && (
                <span className="text-caption leading-none font-normal tracking-tight whitespace-nowrap tabular-nums">{intervals[code]}</span>
              )}
              <span aria-hidden className={`absolute inset-x-0 bottom-0 h-1 ${gradeSolid(code)}`} />
              {suggested && (
                <span aria-hidden className="absolute top-1 right-1 size-1.5 rounded-full bg-slate-700" />
              )}
            </span>
          </label>
        )
      })}
    </div>
  )
}
