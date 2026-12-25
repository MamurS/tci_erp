/**
 * The building blocks of an OBJECT page (a claim, a declaration, an overdue
 * notification, a policy): one header that names the object, its status and
 * what can be done to it; one strip of key figures; facts as label → value
 * rows; and callouts for what needs attention. Composing every object page
 * from these is what keeps them looking like one application.
 */
import { AlertTriangle, CheckCircle2, Info, OctagonAlert } from 'lucide-react'
import { useContext } from 'react'
import type { ReactNode } from 'react'

import { BadgeSizeContext } from './badgeStyles'
import { Card } from './primitives'
import { FactColumnsContext } from './factContext'
import { HeroBand } from './HeroBand'

// ---------------------------------------------------------------------------
// DetailHeader
// ---------------------------------------------------------------------------

interface DetailHeaderProps {
  /** What kind of object this is («Claim», «Declaration»), above the title. */
  eyebrow?: ReactNode
  title: ReactNode
  /** The status badge, set beside the title. */
  status?: ReactNode
  /** Context under the title (policy, policyholder, period), joined by a dot. */
  meta?: ReactNode[]
  /** Primary action first; destructive actions last, as `danger`/`ghost`. */
  actions?: ReactNode
}

export function DetailHeader({ eyebrow, title, status, meta, actions }: DetailHeaderProps) {
  const parts = (meta ?? []).filter((m) => m !== null && m !== undefined && m !== false && m !== '')
  return (
    <HeroBand
      compact
      eyebrow={eyebrow}
      title={title}
      // Header badges are `md` (DESIGN.md «Badges»).
      status={status && <BadgeSizeContext.Provider value="md">{status}</BadgeSizeContext.Provider>}
      actions={actions}
      subtitle={
        parts.length > 0 && (
          // A part that renders nothing (a chip with no group) leaves an empty
          // span: it is hidden, and the dot is drawn only between visible ones.
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 [&_a]:text-accent-700 [&_a]:underline [&_a]:decoration-accent-300 [&_a]:underline-offset-4 [&_a:hover]:decoration-accent-600 [&>span:empty]:hidden [&>span:not(:empty)~span:not(:empty)]:before:mr-2 [&>span:not(:empty)~span:not(:empty)]:before:text-slate-600 [&>span:not(:empty)~span:not(:empty)]:before:content-['·']">
            {parts.map((part, i) => (
              <span key={i} className="inline-flex items-center">
                {part}
              </span>
            ))}
          </span>
        )
      }
    />
  )
}

// ---------------------------------------------------------------------------
// KeyFigures — one card, cells divided by hairlines
// ---------------------------------------------------------------------------

export interface KeyFigure {
  label: ReactNode
  value: ReactNode
  /** One quiet line under the value: the basis, a comparison, a caveat. */
  meta?: ReactNode
  tone?: 'default' | 'pos' | 'warn' | 'neg' | 'muted'
  /** A word rather than a number (a cause, a status): set in the body face. */
  text?: boolean
}

const FIGURE_TONES: Record<NonNullable<KeyFigure['tone']>, string> = {
  default: 'text-accent-600',
  pos: 'text-pos-500',
  warn: 'text-warn-500',
  neg: 'text-neg-500',
  muted: 'text-slate-500',
}

/**
 * The few numbers that matter, side by side in ONE card. Every cell is
 * left-aligned the same way.
 *
 * The cells share the row EQUALLY (flex basis 0), so changing what one of
 * them says («Policies in force» → «Policies» when a view switches) moves
 * nothing. A figure never breaks ("42 000 000 000 UZS" on one line, a
 * trillion too): a cell is never narrower than its figure (min-width auto =
 * min-content, the figure is nowrap), and when a row cannot hold them all
 * whole cells move to the next line instead of a number breaking.
 *
 * Each cell draws its own dividers — a 1px shadow on its left and top edge,
 * clipped by the card where the cell starts a row. A gap over a background
 * would vanish where two cells' fractional edges snap onto one pixel.
 */
export function KeyFigures({ items, className = 'mb-6' }: { items: KeyFigure[]; className?: string }) {
  return (
    <Card className={`overflow-hidden ${className}`}>
      <div className="flex flex-wrap">
        {items.map((item, i) => (
          <div
            key={i}
            data-key-figure
            className={`flex flex-[1_1_0%] flex-col gap-1 bg-white px-5 py-4 shadow-[-1px_0_0_0_var(--color-slate-200),0_-1px_0_0_var(--color-slate-200)] ${item.text ? 'min-w-40' : ''}`}
          >
            <span className="text-caption font-medium text-slate-500">{item.label}</span>
            <span
              className={`${
                item.text
                  ? 'pt-1 text-lead leading-snug font-semibold'
                  : 'font-display text-headline leading-tight font-bold whitespace-nowrap tabular-nums'
              } ${FIGURE_TONES[item.tone ?? 'default']}`}
            >
              {item.value}
            </span>
            {item.meta && <span className="text-caption leading-snug text-slate-500">{item.meta}</span>}
          </div>
        ))}
      </div>
    </Card>
  )
}

// ---------------------------------------------------------------------------
// DescriptionList — facts as label → value rows
// ---------------------------------------------------------------------------

export interface Fact {
  label: ReactNode
  value: ReactNode
  /** A short explanation under the label. */
  hint?: ReactNode
}

/**
 * Label on the left, value on the right, a hairline between rows. Numbers
 * use tabular figures so a column of amounts reads straight down. With
 * `columns={2}` a long list folds into two columns on a wide screen instead
 * of stretching each label away from its value.
 */
export function DescriptionList({ items, columns = 1 }: { items: Fact[]; columns?: 1 | 2 }) {
  const across = useContext(FactColumnsContext)
  if (across)
    return (
      <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,calc(12.5rem*var(--ui-text,1))),1fr))] gap-x-8 gap-y-5">
        {items.map((item, i) => (
          <div key={i} className="flex min-w-0 flex-col gap-1">
            <dt className="text-small text-slate-500">{item.label}</dt>
            <dd className="text-body font-medium wrap-anywhere text-slate-800 tabular-nums">{item.value}</dd>
            {item.hint && <dd className="text-caption text-slate-500">{item.hint}</dd>}
          </div>
        ))}
      </dl>
    )
  return (
    <dl className={`grid text-small ${columns === 2 ? 'gap-x-10 md:grid-cols-2' : ''}`}>
      {items.map((item, i) => (
        <div
          key={i}
          className={`flex items-baseline justify-between gap-6 border-b border-slate-100 py-3 first:pt-0 last:border-b-0 ${
            // In two columns the first row is two items: both start flush, so
            // the columns begin on one line.
            columns === 2 ? 'md:[&:nth-child(2)]:pt-0 md:[&:nth-last-child(2):nth-child(odd)]:border-b-0' : ''
          }`}
        >
          <dt className="min-w-0 text-slate-500">
            {item.label}
            {item.hint && <span className="mt-0.5 block text-caption text-slate-500">{item.hint}</span>}
          </dt>
          <dd className="text-right font-medium text-slate-800 tabular-nums">{item.value}</dd>
        </div>
      ))}
    </dl>
  )
}

// ---------------------------------------------------------------------------
// Callout — what needs attention, said once, with what to do
// ---------------------------------------------------------------------------

type CalloutTone = 'info' | 'warn' | 'neg' | 'pos'

const CALLOUT_TONES: Record<CalloutTone, { box: string; icon: string; Icon: typeof Info }> = {
  info: { box: 'border-accent-200 bg-accent-50/70', icon: 'text-accent-500', Icon: Info },
  warn: { box: 'border-warn-500/30 bg-warn-50', icon: 'text-warn-500', Icon: AlertTriangle },
  neg: { box: 'border-neg-500/30 bg-neg-50', icon: 'text-neg-500', Icon: OctagonAlert },
  pos: { box: 'border-pos-500/25 bg-pos-50', icon: 'text-pos-500', Icon: CheckCircle2 },
}

interface CalloutProps {
  tone?: CalloutTone
  title: ReactNode
  children?: ReactNode
  /** A link or a button: what to do about it. */
  action?: ReactNode
  className?: string
}

/** Amber for what can wait, red for what blocks (DESIGN.md). */
export function Callout({ tone = 'info', title, children, action, className = '' }: CalloutProps) {
  const { box, icon, Icon } = CALLOUT_TONES[tone]
  return (
    <div
      role={tone === 'neg' ? 'alert' : undefined}
      className={`flex items-start gap-3 rounded-lg border px-4 py-3 text-small text-slate-700 ${box} ${className}`}
    >
      <Icon className={`mt-0.5 size-[1.125rem] shrink-0 ${icon}`} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-body font-semibold text-slate-800">{title}</p>
        {children && <div className="mt-0.5 leading-relaxed">{children}</div>}
        {action && <div className="mt-2">{action}</div>}
      </div>
    </div>
  )
}
