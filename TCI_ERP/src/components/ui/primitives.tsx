/**
 * Core UI primitives per DESIGN.md. Screens compose these — no ad-hoc
 * one-off controls.
 *
 * Visual language: cobalt for primary actions, selection and focus, cool
 * neutrals, Inter for everything (set tighter in titles and key figures),
 * hairline borders, soft shadows. The dark frame belongs to the shell and
 * the bands (HeroBand).
 */
import { Suspense, createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { BADGE_TONES, BadgeSizeContext, badgeClassName } from './badgeStyles'
import type { BadgeSize, BadgeTone } from './badgeStyles'
import { buttonClassName } from './buttonStyles'
import { FieldLabelIdContext } from './fieldContext'
import type { ButtonVariant } from './buttonStyles'
import { COL, tableMinWidth } from './columns'
import { OnBandContext } from './bandContext'
import { ErrorBoundary } from './ErrorBoundary'
import { HeroBand } from './HeroBand'
import { PageHelpContext } from './pageHelp'
import { Pictogram } from './pictograms'
import type { PictogramName } from './pictogramNames'
import { DENSITY_CELL, TablePrefsContext, hiddenColumnsCss, useDensity, useHiddenColumns } from './tablePrefs'
import { DockEdge, DockLeaveGuard, DockSwitch } from './DockParts'
import { holdDock, mayStandBeside, noteModals, useDock } from './dock'
import { ParentLayer } from './layerContext'
import { Portal } from './Overlay'
import { useFocusTrap, useLayerZ } from './overlayHooks'
import type { ColumnWidth } from './columns'
import { CONTROL_HEIGHT } from './controlHeight'
import { CELL_PAD, FILL_MIN, boxAtFullText, yieldColumns } from './columnFit'
import { useUiTextScaleValue } from '../../lib/uiScale'
import type {
  ButtonHTMLAttributes,
  ComponentProps,
  HTMLAttributes,
  MouseEvent,
  ReactNode,
  RefObject,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react'

// ---------------------------------------------------------------------------
// Button (styles in buttonStyles.ts, shared with LinkButton)
// ---------------------------------------------------------------------------

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: 'md' | 'sm'
  /** Working: a spinner INSIDE the same box. The label keeps its place
   * (invisible), so the button is exactly as wide and tall as before and
   * nothing beside it moves; it is disabled while it works. */
  loading?: boolean
  /** Just done (useFlash): a check in the same box for about a second —
   * the confirmation where the eye already is, instead of a toast. */
  done?: boolean
}

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  loading = false,
  done = false,
  children,
  disabled,
  ...rest
}: ButtonProps) {
  const { t } = useTranslation()
  const onBand = useContext(OnBandContext)
  return (
    <button
      type="button"
      className={buttonClassName(onBand && variant === 'primary' ? 'onBand' : variant, size, `relative ${className}`)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? (
        <>
          <span className="invisible contents">{children}</span>
          <span aria-hidden className="absolute inset-0 flex items-center justify-center">
            <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
          </span>
        </>
      ) : done ? (
        <>
          <span className="invisible contents">{children}</span>
          <span className="animate-fade-in absolute inset-0 flex items-center justify-center" role="status">
            <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true">
              <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="sr-only">{t('ui.saved')}</span>
          </span>
        </>
      ) : (
        children
      )}
    </button>
  )
}

// ---------------------------------------------------------------------------
// Form controls
// ---------------------------------------------------------------------------

const CONTROL_CLASSES =
  'w-full min-w-0 rounded-md border border-slate-300 bg-white px-3 text-body text-slate-800 shadow-[inset_0_1px_1px_rgb(0_0_0/0.03)] transition-colors placeholder:text-slate-400 hover:border-slate-400 focus:border-accent-500 focus:outline-none focus:ring-3 focus:ring-accent-500/20 disabled:bg-slate-50 disabled:text-slate-400 in-data-invalid:border-danger-500 in-data-invalid:focus:ring-danger-500/20'

interface FieldProps {
  label?: string
  /** Helper text under the control (text, or text with a link). */
  hint?: ReactNode
  /** What is wrong with the value, shown under the control in red once the
   * person has left the field (validate on blur, never while typing). */
  error?: string | null
  children: ReactNode
  className?: string
}

/** A label ABOVE its control, in sentence case (Prompt 30: easier to scan
 * than capitals); the hint or the error under it. */
export function Field({ label, hint, error, children, className = '' }: FieldProps) {
  const labelId = useId()
  return (
    <label data-field className={`flex min-w-0 flex-col gap-2 ${className}`} data-invalid={error ? '' : undefined}>
      {label && (
        <span id={labelId} className="text-small font-medium text-slate-700">
          {label}
        </span>
      )}
      <FieldLabelIdContext.Provider value={label ? labelId : undefined}>{children}</FieldLabelIdContext.Provider>
      {error ? (
        <span className="text-caption font-medium text-danger-700" role="alert">
          {error}
        </span>
      ) : (
        hint && <span className="text-caption text-slate-500">{hint}</span>
      )}
    </label>
  )
}

/** Field for a GROUP of controls — cards, chips, a scale. Not a <label>: a
 * press on the caption of a label activates the first button inside it.
 * `column`: one figure with its shortcuts, so in a wide form (`form-flow`)
 * it takes one column beside the other fields, not a row of its own. */
export function FieldGroup({ label, hint, error, children, className = '', column = false }: FieldProps & { column?: boolean }) {
  const labelId = useId()
  return (
    <div
      role="group"
      data-field={column ? '' : undefined}
      aria-labelledby={label ? labelId : undefined}
      className={`flex min-w-0 flex-col gap-2 ${className}`}
    >
      {label && (
        <span id={labelId} className="text-small font-medium text-slate-700">
          {label}
        </span>
      )}
      {children}
      {error ? (
        <span className="text-caption font-medium text-danger-700" role="alert">
          {error}
        </span>
      ) : (
        hint && <span className="text-caption text-slate-500">{hint}</span>
      )}
    </div>
  )
}

/** A titled group of fields in a long form: what belongs together, together. */
export function FormSection({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-3 in-data-[dialog=form]:form-flow border-t border-slate-100 pt-4 first:border-t-0 first:pt-0">
      <legend className="float-left mb-1 w-full text-body font-semibold text-slate-800">{title}</legend>
      {hint && <p className="-mt-2 text-caption text-slate-500">{hint}</p>}
      {children}
    </fieldset>
  )
}

/** React 19: `ref` is an ordinary prop and reaches the <input> through rest. */
export function Input({ className = '', ...rest }: ComponentProps<'input'>) {
  return <input className={`${CONTROL_HEIGHT} ${CONTROL_CLASSES} ${className}`} {...rest} />
}

export function Textarea({ className = '', ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={`${CONTROL_CLASSES} min-h-20 py-2 ${className}`} {...rest} />
}

export function Select({ className = '', children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={`select-chevron truncate ${CONTROL_HEIGHT} ${CONTROL_CLASSES} pr-9 ${className}`} {...rest}>
      {children}
    </select>
  )
}

// ---------------------------------------------------------------------------
// Card
// ---------------------------------------------------------------------------

/** A Card takes any div attribute besides its look — a `data-*` hook, an
 * aria label — and passes it on. */
interface CardProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children' | 'className'> {
  children: ReactNode
  className?: string
}

/** Inside a card: an empty state needs no frame of its own (no box in a box). */
const FramedContext = createContext(false)

export function Card({ children, className = '', ...rest }: CardProps) {
  return (
    <FramedContext.Provider value={true}>
      <div {...rest} className={`rounded-lg border border-slate-200/80 bg-white shadow-card ${className}`}>
        {children}
      </div>
    </FramedContext.Provider>
  )
}

// ---------------------------------------------------------------------------
// Section title — the body face, semibold, sentence case (Prompt 30: the
// display face is for page titles and key figures only; no decorative marker)
// ---------------------------------------------------------------------------

interface SectionTitleProps {
  children: ReactNode
  /** Right-aligned controls on the same line. */
  actions?: ReactNode
  /** One line of explanation under the title. */
  hint?: ReactNode
  /** A blue hairline under the title, as in the printed report. */
  rule?: boolean
  className?: string
}

export function SectionTitle({ children, actions, hint, rule = false, className = '' }: SectionTitleProps) {
  if (hint)
    return (
      <div className={className}>
        <SectionTitle actions={actions} rule={rule}>
          {children}
        </SectionTitle>
        <p className="mt-1 text-caption leading-relaxed text-slate-500">{hint}</p>
      </div>
    )
  return (
    // One height for every section title, with or without a button beside
    // it (a small button is 32px), so neighbouring titles line up and a
    // button never hangs over the content below.
    <div
      className={`flex min-h-8 flex-wrap items-center justify-between gap-x-3 gap-y-2 ${
        rule ? 'border-b border-slate-200 pb-2' : ''
      } ${className}`}
    >
      <h2 className="flex items-center gap-2 text-lead leading-tight font-semibold text-slate-800">{children}</h2>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

// ---------------------------------------------------------------------------
// PanelGrid / Panel — cards side by side whose contents start on one line
// ---------------------------------------------------------------------------

interface PanelGridProps {
  /** Column template; one column below the breakpoint. */
  cols?: string
  /** The gap between the cards (gap-5 by default). */
  gap?: string
  className?: string
  children: ReactNode
}

/**
 * A row of cards side by side (DESIGN.md «Side-by-side cards») — the ONE
 * way to put cards next to each other:
 *
 * - every card in a line is as tall as the tallest (the grid stretches its
 *   children): content stays top-aligned and the spare space stays at the
 *   bottom of the shorter card;
 * - a Panel is a two-row SUBGRID of this grid (head, body): the heads share
 *   a height, so the bodies start on one line, and the bodies share the
 *   rest; a Panel's `footer` is pinned to the bottom of its body, so the
 *   action bars of a row sit on one line at the bottom of the cards;
 * - any other child (a Card, or a component whose root is one) spans the
 *   same two rows and simply stretches; a growable element inside a Panel
 *   body (a list, a preview, a textarea) can take the spare height with
 *   `h-full`;
 * - `data-card-row` lets the layout guard check that the bottoms agree
 *   (e2e/layout/cardRows.spec.ts).
 */
export function PanelGrid({ cols = 'lg:grid-cols-2', gap = 'gap-5', className = '', children }: PanelGridProps) {
  return (
    <div data-card-row className={`grid grid-cols-1 *:row-span-2 ${gap} ${cols} ${className}`}>
      {children}
    </div>
  )
}

interface PanelProps {
  title: ReactNode
  hint?: ReactNode
  actions?: ReactNode
  /** An action bar pinned to the bottom of the card; inside a PanelGrid the
   * footers of a row line up on one baseline. */
  footer?: ReactNode
  className?: string
  children: ReactNode
}

/** A titled card. Inside a PanelGrid its body lines up with its neighbours'
 * and its footer with theirs, at the bottom of a card as tall as the row. */
export function Panel({ title, hint, actions, footer, className = '', children }: PanelProps) {
  return (
    <Card className={`row-span-2 grid min-w-0 grid-rows-subgrid gap-y-0 p-5 ${className}`}>
      <SectionTitle actions={actions} hint={hint} className="mb-3 min-w-0 self-start">
        {title}
      </SectionTitle>
      {/* The body takes the row's height; the footer sits at its bottom. */}
      <div className="flex min-w-0 flex-col">
        <div className="min-w-0 flex-1">{children}</div>
        {footer && <div className="min-w-0 pt-4">{footer}</div>}
      </div>
    </Card>
  )
}

// ---------------------------------------------------------------------------
// StatCard — a key figure with its comparison (report «Key figures» style)
// ---------------------------------------------------------------------------

interface StatCardProps {
  label: ReactNode
  value: ReactNode
  /** Secondary line: prior period, change, context. */
  meta?: ReactNode
  /** Optional icon in the top-right corner. */
  icon?: ReactNode
  tone?: 'default' | 'warn' | 'neg' | 'pos'
  onClick?: () => void
  className?: string
}

const STAT_TONES: Record<NonNullable<StatCardProps['tone']>, string> = {
  default: 'border-t-accent-500',
  pos: 'border-t-pos-500',
  warn: 'border-t-warning-400',
  neg: 'border-t-neg-500',
}

export function StatCard({
  label,
  value,
  meta,
  icon,
  tone = 'default',
  onClick,
  className = '',
}: StatCardProps) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`group flex flex-col gap-1 rounded-lg border border-slate-200/90 border-t-[3px] bg-white px-4 pt-3 pb-4 text-left shadow-card transition-shadow ${
        STAT_TONES[tone]
      } ${onClick ? 'cursor-pointer hover:shadow-pop focus-visible:outline-2 focus-visible:outline-accent-500' : ''} ${className}`}
    >
      <span className="flex items-start justify-between gap-2 text-caption font-medium text-slate-500">
        {label}
        {icon && <span className="text-slate-500 [&_svg]:size-4">{icon}</span>}
      </span>
      <span className="num text-left font-display text-headline leading-none font-bold text-accent-600">
        {value}
      </span>
      {meta && <span className="mt-0.5 text-caption text-slate-500">{meta}</span>}
    </Tag>
  )
}

// ---------------------------------------------------------------------------
// Badge
// ---------------------------------------------------------------------------

interface BadgeProps {
  tone?: BadgeTone
  /** `sm` (tables, rows) or `md` (beside a page title); by default the size
   * of the slot it sits in (BadgeSizeContext), `sm` anywhere else. */
  size?: BadgeSize
  title?: string
  children: ReactNode
}

/** A badge (DESIGN.md «Badges», badgeStyles.ts). */
export function Badge({ tone = 'neutral', size, title, children }: BadgeProps) {
  const slot = useContext(BadgeSizeContext)
  const resolved = size ?? slot
  // Never wider than its cell: a label longer than the column reserved for it
  // is cut with an ellipsis (a fixed Table names it in full on hover) instead
  // of widening the column or wrapping the row.
  const text = typeof children === 'string' ? children : undefined
  return (
    <span data-badge={resolved} title={title} className={badgeClassName(resolved, BADGE_TONES[tone])}>
      {text !== undefined ? <span className="min-w-0 truncate">{text}</span> : children}
    </span>
  )
}

// ---------------------------------------------------------------------------
// Segmented control
// ---------------------------------------------------------------------------

export interface SegmentedOption {
  key: string
  label: string
  disabled?: boolean
}

interface SegmentedProps {
  value: string
  options: SegmentedOption[]
  onChange: (key: string) => void
  ariaLabel?: string
  /** "solid": the selected option in full accent — a view switch in a page
   * header (List | Triage). */
  tone?: 'default' | 'solid'
}

const SEGMENT_ON = {
  default: 'bg-accent-100 text-accent-700 ring-1 ring-accent-300 ring-inset focus-visible:ring-2 focus-visible:ring-accent-600',
  solid: 'bg-accent-600 text-white focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-inset',
}

/**
 * Small mutually-exclusive switch (a view, a filter, a currency). As tall as
 * the buttons and selects beside it, and the chosen segment fills it to the
 * edge: the frame is an inset shadow the segment covers, so no white rim is
 * left around the colour (owner, 2026-12-25).
 */
export function Segmented({ value, options, onChange, ariaLabel, tone = 'default' }: SegmentedProps) {
  return (
    <div
      // Wider than a phone: it scrolls inside its own box, never the page.
      className={`scrollbar-none inline-flex max-w-full overflow-x-auto rounded-md bg-white shadow-[inset_0_0_0_1px_var(--color-slate-300)] ${CONTROL_HEIGHT}`}
      role="group"
      aria-label={ariaLabel}
    >
      {options.map((option) => (
        <button
          key={option.key}
          type="button"
          disabled={option.disabled}
          aria-pressed={option.key === value}
          onClick={() => onChange(option.key)}
          className={`h-full shrink-0 rounded-md px-3 text-small font-semibold whitespace-nowrap transition-colors focus-visible:outline-none ${
            option.key === value
              ? SEGMENT_ON[tone]
              : 'text-slate-600 hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-accent-600 focus-visible:ring-inset'
          } ${option.disabled ? 'cursor-not-allowed opacity-50' : ''}`}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
// PageHeader
// ---------------------------------------------------------------------------

interface PageHeaderProps {
  title: ReactNode
  /** Badges beside the title (a status, a grade, roles): `md`, centred on
   * the title, in the body font — never inside the heading itself. */
  status?: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  /** Small line above the title (section / breadcrumb). */
  eyebrow?: ReactNode
  /** A registry's or a queue's header: the compact navy band (HeroBand).
   * Its subtitle and actions sit on navy — plain text, buttons, a Segmented. */
  band?: boolean
}

export function PageHeader({ title, status, subtitle, actions, eyebrow, band = false }: PageHeaderProps) {
  if (band) {
    return (
      <HeroBand
        compact
        eyebrow={eyebrow}
        title={title}
        status={status && <BadgeSizeContext.Provider value="md">{status}</BadgeSizeContext.Provider>}
        subtitle={subtitle}
        actions={actions}
      />
    )
  }
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && (
          <div className="mb-1 text-caption font-semibold text-accent-500">
            {eyebrow}
          </div>
        )}
        <div data-badge-row className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="font-display text-headline leading-tight font-semibold text-slate-800">
            {title}
          </h1>
          <PageHelpSlot />
          {status && (
            <BadgeSizeContext.Provider value="md">
              <span className="inline-flex flex-wrap items-center gap-2">{status}</span>
            </BadgeSizeContext.Provider>
          )}
        </div>
        {subtitle && <p className="mt-1 max-w-3xl text-body text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

/** The user guide's «?» for the page, beside its title (pageHelp.ts). */
function PageHelpSlot({ inverse = false }: { inverse?: boolean }) {
  const Help = useContext(PageHelpContext)
  // On a phone the top bar's «?» opens the same page.
  return Help ? (
    <span className="phone:hidden">
      <Help inverse={inverse} />
    </span>
  ) : null
}

// ---------------------------------------------------------------------------
// SectionPage / ViewBar
// ---------------------------------------------------------------------------

interface SectionPageProps {
  title: ReactNode
  subtitle?: ReactNode
  tabs: TabDef[]
  active: string
  onChange: (key: string) => void
  children: ReactNode
  /** The section's key figures as inverse KpiCards, in ONE line beside the
   * title on every view: the tabs never move and the list starts high
   * (audit 2026-12: the tiles pushed the rows off the first screen). */
  figures?: ReactNode
  /** What the section is for doing, at the right of the tabs on every view. */
  actions?: ReactNode
}

/**
 * A section with views (?view=): ONE header and ONE strip of tabs that never
 * move when the view changes — same width, same title, same subtitle. What a
 * view needs to say or offer goes in its ViewBar below the tabs. It takes the
 * shell's full content width like every other page, so the title does not
 * jump sideways when the person moves between sections.
 */
export function SectionPage({ title, subtitle, tabs, active, onChange, children, figures, actions }: SectionPageProps) {
  return (
    <div>
      {figures ? (
        <HeroBand title={title} compact line>
          {figures}
        </HeroBand>
      ) : (
        <PageHeader band title={title} subtitle={subtitle} />
      )}
      <div className="mb-5 flex flex-wrap-reverse items-center gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 phone:basis-full" data-tour="section-tabs">
          <Tabs tabs={tabs} active={active} onChange={onChange} />
        </div>
        {actions}
      </div>
      {/* Views load lazily; the header and the tabs must not blink while one does. */}
      <Suspense
        fallback={
          <div className="flex min-h-64 items-center justify-center">
            <Spinner />
          </div>
        }
      >
        <ErrorBoundary resetKey={active}>{children}</ErrorBoundary>
      </Suspense>
    </div>
  )
}

interface ViewBarProps {
  /** One line on what this view is for. */
  hint?: ReactNode
  /** The view's own controls: filters, switches, its primary action. */
  actions?: ReactNode
}

/** The row under a section's tabs: the view's hint on the left, its actions
 * on the right, one fixed minimum height so the content below starts at the
 * same place in every view that has one. */
export function ViewBar({ hint, actions }: ViewBarProps) {
  if (!hint && !actions) return null
  return (
    <div className="mb-5 flex min-h-9 flex-wrap items-center justify-between gap-x-6 gap-y-3">
      {hint ? <p className="max-w-3xl min-w-0 flex-1 phone:basis-full text-small leading-relaxed text-slate-500">{hint}</p> : <span />}
      {actions && <div className="flex max-w-full shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

// ---------------------------------------------------------------------------
// EmptyState
// ---------------------------------------------------------------------------

interface EmptyStateProps {
  title: string
  hint?: string
  action?: ReactNode
  /** A small icon in a disc, instead of the pictogram. */
  icon?: ReactNode
  /** The drawing that says what is missing (pictograms.tsx); `inbox` by default. */
  pictogram?: PictogramName
}

export function EmptyState({ title, hint, action, icon, pictogram = 'inbox' }: EmptyStateProps) {
  // On the page it is its own dashed box; inside a card or a panel the card
  // already frames it, so it is only the message.
  const framed = useContext(FramedContext)
  return (
    <div
      // The guided tour reads an empty list from this (features/tour/dom.ts).
      data-tour-empty
      className={`flex flex-col items-center justify-center gap-2 text-center ${
        framed ? 'px-4 py-8' : 'rounded-lg border border-dashed border-slate-300 bg-white/70 px-6 py-14'
      }`}
    >
      {icon ? (
        <span className="mb-1 flex size-11 items-center justify-center rounded-full bg-slate-100 text-slate-500 [&_svg]:size-5">
          {icon}
        </span>
      ) : (
        <Pictogram name={pictogram} className={`mb-1 ${framed ? 'size-12' : 'size-16'}`} />
      )}
      <p className="text-body font-semibold text-slate-800">{title}</p>
      {hint && <p className="max-w-md text-small leading-relaxed text-slate-500">{hint}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------------

/**
 * A number in a pill — a tab's count, a sidebar badge, a filter chip's count.
 * Tabular digits, centred in a box at least `digits` wide, so a count going
 * from 9 to 10 (or a refetch) never pushes the label or the pill beside it.
 * The tone (background and text colour) is the caller's.
 */
export function Count({
  value,
  digits = 2,
  className = '',
  title,
}: {
  value: ReactNode
  digits?: number
  className?: string
  title?: string
}) {
  // The counter form of the `sm` badge (DESIGN.md «Badges»): its height,
  // font, text size and weight, with the narrower counter padding (px-1.5)
  // and a minimum width of `digits` numerals; only the tone (the caller's)
  // varies.
  return (
    <span
      data-badge="sm"
      title={title}
      style={{ minWidth: `calc(${digits}ch + 0.75rem)` }}
      className={`inline-flex h-text-5 shrink-0 items-center justify-center rounded-full px-2 font-sans text-caption leading-text-4 font-medium tabular-nums normal-case ${className}`}
    >
      {value}
    </span>
  )
}

export interface TabDef {
  key: string
  label: string
  /** Counter after the label. `null` keeps its place while it has nothing
   * to show (loading, or zero), so the tabs beside it never move when it
   * appears; leave it out on a tab that never counts. */
  count?: number | null
}

interface TabsProps {
  tabs: TabDef[]
  active: string
  onChange: (key: string) => void
  size?: 'md' | 'sm'
}

export function Tabs({ tabs, active, onChange, size = 'md' }: TabsProps) {
  // A section with many views tightens its tabs so the strip still fits a
  // laptop (1280 px) in every language instead of scrolling; credit limits,
  // with seven views, tightens once more.
  const dense = tabs.length > 5
  const crowded = tabs.length > 6
  const pad =
    size === 'sm'
      ? 'px-3 py-2 text-small'
      : crowded
        ? 'px-1 py-3 text-caption leading-text-5 xl:text-small'
        : dense
          ? 'px-2 py-3 text-body'
          : 'px-3 py-3 text-body'
  // The rule under the tabs is an inset shadow, not a border: the selected
  // tab's underline then sits ON it without a negative margin, so the strip
  // never overflows vertically (which showed a stray scrollbar on Windows).
  return (
    <div
      className={`scrollbar-thin flex ${crowded ? '' : dense ? 'gap-0.5' : 'gap-1'} overflow-x-auto overflow-y-hidden shadow-[inset_0_-1px_0_var(--color-slate-200)]`}
      role="tablist"
    >
      {tabs.map((tab) => {
        const selected = tab.key === active
        return (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(tab.key)}
            className={`flex shrink-0 items-center ${crowded ? 'gap-1' : 'gap-2'} border-b-2 font-medium whitespace-nowrap transition-colors ${pad} ${
              selected
                ? 'border-accent-500 text-accent-600'
                : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800'
            }`}
          >
            {tab.label}
            {tab.count !== undefined && (
              <Count
                value={tab.count ?? ''}
                className={`${tab.count === null ? 'invisible' : ''} ${
                  selected ? 'bg-accent-100 text-accent-700' : 'bg-slate-100 text-slate-500'
                }`}
              />
            )}
          </button>
        )
      })}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Modal
// ---------------------------------------------------------------------------

export type ModalSize = 'sm' | 'md' | 'form' | 'lg' | 'xl' | 'studio'

const MODAL_WIDTH: Record<ModalSize, string> = {
  sm: 'max-w-lg',
  md: 'max-w-2xl',
  form: 'max-w-5xl',
  lg: 'max-w-4xl',
  xl: 'max-w-6xl',
  studio: 'h-full max-w-[112rem]',
}

const MODAL_ICON: Record<'default' | 'danger' | 'success', string> = {
  default: 'bg-accent-50 text-accent-700 ring-accent-100',
  danger: 'bg-danger-50 text-danger-700 ring-danger-100',
  success: 'bg-success-50 text-success-700 ring-success-100',
}

interface ModalProps {
  open: boolean
  title: string
  /** One sentence under the title: what this form does. */
  description?: ReactNode
  /** The mark of the action, in a tile beside the title. */
  icon?: ReactNode
  /** The mark's colour: danger for what destroys, success for a result. */
  tone?: 'default' | 'danger' | 'success'
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  /** Left of the buttons: what is still missing, or what will happen. */
  status?: ReactNode
  /** sm — a question; md — one or two fields (the default); form — a form,
   * wide and low: its short fields stand side by side (`form-flow`); lg — a
   * text or a table; xl — a form beside its context; studio — a workspace. */
  size?: ModalSize
  /** The older spelling of `size="lg"`. */
  wide?: boolean
  /** The body lays itself out: no padding, no scroll of its own (a studio). */
  flush?: boolean
  /** Something typed here would be lost: Escape, × and a press outside ask
   * first. */
  unsaved?: boolean
  /** A decision: on a wide window it stands beside the page, which stays
   * alive (dock.ts); on a narrow one, or inside another dialog, it is the
   * ordinary dialog. */
  beside?: boolean
}

/** Open modals, innermost last: Escape closes only the one on top. */
const openModals: string[] = []

/** While any dialog is open the page under it does not scroll (index.css):
 * it would carry the demo bar away, and a dialog is sized from that bar. */
const holdPage = () => {
  document.documentElement.toggleAttribute('data-modal-open', openModals.length > 0)
  noteModals(openModals)
}

/**
 * A dialog. It is portalled to <body> on the modal layer (layers.ts), so it
 * is never clipped or sized by whatever opened it — the top bar, a table row,
 * an Agenda row. Centred in the viewport below the demo banner
 * (`--demo-banner-bottom`) — on a phone a sheet at the bottom edge — at most
 * the viewport's height less a margin: a long form scrolls between the fixed
 * head and buttons. The backdrop covers the
 * whole viewport — `w-screen`, not `inset-0`: a fixed box stops at the page's
 * reserved scrollbar gutter (`scrollbar-gutter: stable`), which would leave a
 * strip uncovered where scrollbars are hidden or overlaid; Tab stays inside; Escape (the top dialog only) and a press
 * on the backdrop close it; focus returns to what opened it. A press on the
 * backdrop never throws away what was typed; with `unsaved` nothing does
 * without asking.
 */
export function Modal({
  open,
  title,
  description,
  icon,
  tone = 'default',
  onClose,
  children,
  footer,
  status,
  size,
  wide = false,
  flush = false,
  unsaved = false,
  beside = false,
}: ModalProps) {
  const { t } = useTranslation()
  const titleId = useId()
  const descriptionId = useId()
  const dock = useDock()
  const inOverlay = useContext(ParentLayer) !== null
  const mayDock = beside && dock.possible && !inOverlay && mayStandBeside(titleId, dock)
  const docked = mayDock && !dock.full
  const zIndex = useLayerZ(docked ? 'drawer' : 'modal')
  const dialogRef = useRef<HTMLDivElement>(null)
  const typed = useRef(false)
  const [asking, setAsking] = useState(false)
  const requestClose = () => {
    if (unsaved) setAsking(true)
    else onClose()
  }
  const closeRef = useRef(requestClose)
  useEffect(() => {
    closeRef.current = requestClose
  })

  useEffect(() => {
    if (!open || docked) return
    typed.current = false
    openModals.push(titleId)
    holdPage()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && openModals[openModals.length - 1] === titleId) closeRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      setAsking(false)
      const at = openModals.lastIndexOf(titleId)
      if (at >= 0) openModals.splice(at, 1)
      holdPage()
    }
  }, [open, docked, titleId])

  // Beside the page: Escape is the form's only while the person is in it.
  useEffect(() => {
    if (!open || !docked) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && openModals.length === 0 && dialogRef.current?.contains(document.activeElement))
        closeRef.current()
    }
    window.addEventListener('keydown', onKey)
    dialogRef.current?.focus({ preventScroll: true })
    return () => window.removeEventListener('keydown', onKey)
  }, [open, docked])
  useLayoutEffect(() => {
    if (!open || !docked) return
    holdDock(titleId, dock.width)
  }, [open, docked, dock.width, titleId])
  useLayoutEffect(() => {
    if (!open || !docked) return
    return () => holdDock(titleId, null)
  }, [open, docked, titleId])

  // Focus moves to the dialog (or to the field it focuses itself): a picker
  // that opens its list on focus must not open by itself.
  useFocusTrap(dialogRef, open && !docked)

  if (!open) return null
  const width = MODAL_WIDTH[size ?? (wide ? 'lg' : 'md')]
  return (
    // One tree for both places: switching between them keeps what was typed.
    <Portal layer={docked ? 'drawer' : 'modal'}>
      <div
        data-overlay={docked ? 'dock' : 'modal'}
        data-backdrop={docked ? undefined : ''}
        style={docked ? { zIndex, width: `${dock.width}rem` } : { zIndex, paddingTop: 'calc(var(--demo-banner-bottom, 0px) + 1rem)' }}
        className={
          docked
            ? 'fixed inset-y-0 right-0 flex border-l border-slate-200 shadow-pop'
            : 'fixed inset-y-0 left-0 flex w-screen items-end justify-center overflow-hidden bg-scrim/50 backdrop-blur-[3px] sm:items-center sm:px-4 sm:pb-4'
        }
        onMouseDown={(e) => {
          if (!docked && e.target === e.currentTarget && !typed.current) requestClose()
        }}
      >
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal={docked ? undefined : true}
          aria-labelledby={titleId}
          aria-describedby={description ? descriptionId : undefined}
          tabIndex={-1}
          data-dialog={size ?? (wide ? 'lg' : 'md')}
          // The head and the buttons stay put; a long form scrolls between them.
          className={
            docked
              ? 'dock-box relative flex h-full w-full min-w-0 flex-col overflow-clip bg-white focus:outline-none'
              : `animate-dialog-in flex max-h-full w-full min-w-0 flex-col ${width} overflow-clip rounded-t-2xl bg-white shadow-pop ring-1 ring-slate-900/5 focus:outline-none sm:rounded-2xl`
          }
        >
          {docked && <DockEdge width={dock.width} />}
          <div className="flex shrink-0 items-start gap-4 px-5 pt-5 pb-4 sm:px-6">
            {icon && (
              <span
                aria-hidden
                className={`flex size-10 shrink-0 items-center justify-center rounded-xl ring-1 [&_svg]:size-5 ${MODAL_ICON[tone]}`}
              >
                {icon}
              </span>
            )}
            <div className={`min-w-0 flex-1 ${icon && !description ? 'self-center' : ''}`}>
              <h2 id={titleId} className="text-lead font-semibold text-pretty text-slate-800">
                {title}
              </h2>
              {description && (
                <p id={descriptionId} className="mt-1 text-small text-pretty text-slate-600">
                  {description}
                </p>
              )}
            </div>
            {mayDock && (
              <DockSwitch
                docked={docked}
                className="-mt-1 -mr-3 flex size-8 shrink-0 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-accent-500"
              />
            )}
            <button
              type="button"
              onClick={requestClose}
              aria-label={t('common.close')}
              className="-mt-1 -mr-2 flex size-8 shrink-0 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-accent-500"
            >
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </button>
          </div>
          {/* Fields placed directly in a dialog are spaced evenly, never touching. */}
          <div
            onChange={() => {
              typed.current = true
            }}
            className={
              flush
                ? 'flex min-h-0 flex-1 flex-col'
                : `scrollbar-thin ${size === 'form' ? 'form-flow' : 'flex flex-col gap-5'} min-h-0 min-w-0 overflow-y-auto px-5 pt-1 sm:px-6 ${footer ? 'pb-5' : 'pb-6'} ${size === 'studio' ? 'flex-1' : ''}`
            }
          >
            {children}
          </div>
          {footer && (
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-x-3 gap-y-3 border-t border-slate-200 bg-slate-50/70 px-5 py-4 sm:px-6">
              {status && <div className="mr-auto min-w-0 flex-1 basis-60 text-small text-slate-600">{status}</div>}
              {footer}
            </div>
          )}
        </div>
      </div>
      {docked && <DockLeaveGuard dirty={unsaved} />}
      {asking && (
        <Modal
          open
          size="sm"
          tone="danger"
          icon={<WarningMark />}
          title={t('ui.unsaved.title')}
          description={t('ui.unsaved.message')}
          onClose={() => setAsking(false)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setAsking(false)}>
                {t('ui.unsaved.stay')}
              </Button>
              <Button variant="danger" onClick={onClose}>
                {t('ui.unsaved.leave')}
              </Button>
            </>
          }
        >
          {null}
        </Modal>
      )}
    </Portal>
  )
}

function WarningMark() {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10 3.5l7.5 13h-15z M10 8.5v3.5 M10 14.4v.1" />
    </svg>
  )
}

// ---------------------------------------------------------------------------
// Table (dense financial variant)
// ---------------------------------------------------------------------------

interface TableProps {
  children: ReactNode
  dense?: boolean
  className?: string
  /**
   * One width per column (columns.ts: `COL.*`, `labelCol`, `actionsCol`, or
   * any CSS width). The table is then laid out FIXED: a column is exactly
   * that wide whatever its cells hold, so nothing moves when a status, a
   * button or a translation changes. Cells keep to one line and cut with an
   * ellipsis; a cut cell shows its full text on hover.
   */
  columns?: readonly ColumnWidth[]
  /** The narrowest a fill column may get before the table scrolls sideways
   * (columnFit.ts FILL_MIN: a name stays a name, never «DEMO …»). */
  fillMin?: string
  /** Columns that give way, first to last, when the table is too narrow for
   * its names: secondary facts the row's own page shows. They come back by
   * themselves on a wider screen, or with the line under the table. */
  yields?: readonly number[]
  /** A registry's name for its remembered column choice (TableSettings with
   * the same id hides and shows the columns). */
  id?: string
  /** A long list: the head stays in view while the rows scroll (the table
   * scrolls inside a box as tall as the viewport allows). */
  stickyHead?: boolean
  /** The first column (the name) stays in view while a wide table scrolls
   * sideways. */
  freezeFirst?: boolean
}

/** A cut cell (or a `truncate` element in it) names its full text on hover. */
function titleIfCut(event: MouseEvent<HTMLTableElement>) {
  const target = event.target as HTMLElement
  const el = target.closest<HTMLElement>('.truncate') ?? target.closest<HTMLElement>('td, th')
  if (!el || !event.currentTarget.contains(el)) return
  const cut = el.scrollWidth > el.clientWidth + 1
  if (cut && !el.hasAttribute('title')) {
    el.setAttribute('title', el.innerText.trim())
    el.dataset.autoTitle = '1'
  } else if (!cut && el.dataset.autoTitle) {
    el.removeAttribute('title')
    delete el.dataset.autoTitle
  }
}

/** A column reserves room for its text (columns.ts), so it widens with the
 * person's text size (uiScale.ts, 0081); the cell's padding does not. */
function textSizedWidth(width: string, pad: number, columns = 1): string {
  return `calc(${width} * var(--ui-text, 1) - ${pad * columns}rem * (var(--ui-text, 1) - 1))`
}

/**
 * Names every body cell after its column (`data-label`), which is what
 * `.table-stack` prints beside the value on a phone, where the head is gone.
 * A cell that spans columns, or whose column has no name, stays unnamed.
 */
function useStackLabels(ref: RefObject<HTMLTableElement | null>, on: boolean) {
  useEffect(() => {
    const table = ref.current
    if (!on || !table) return
    const label = () => {
      const heads = [...(table.tHead?.rows[0]?.cells ?? [])].map((th) => (th.textContent ?? '').trim())
      for (const body of [...table.tBodies, ...(table.tFoot ? [table.tFoot] : [])])
        for (const row of body.rows) {
          const whole = row.cells.length === heads.length
          ;[...row.cells].forEach((cell, i) => {
            const name = whole && !cell.hasAttribute('data-actions') ? heads[i] : ''
            if (name) cell.dataset.label = name
            else delete cell.dataset.label
          })
        }
    }
    label()
    const observer = new MutationObserver(label)
    observer.observe(table, { childList: true, subtree: true, characterData: true })
    return () => observer.disconnect()
  }, [ref, on])
}

/** Scrollable table container. `dense` is the financial variant: tighter
 * rows and a sentence-case head. */
export function Table({ children, dense = false, className = '', columns, fillMin = FILL_MIN, yields, id: registryId, stickyHead = false, freezeFirst = false }: TableProps) {
  // Row density is the person's choice (TableSettings); the financial
  // (dense) variant keeps its own tight rows.
  const [density] = useDensity()
  const [chosen] = useHiddenColumns(registryId)
  const autoId = useId()
  const id = registryId ?? (yields ? autoId : undefined)
  const boxRef = useRef<HTMLDivElement>(null)
  const [showAll, setShowAll] = useState(false)
  const yielded = useYieldedColumns(boxRef, columns, fillMin, yields, chosen)
  const hidden = showAll ? chosen : [...chosen, ...yielded]
  const visibleColumns = columns?.filter((_, i) => !hidden.includes(i))
  // On the page a table is its own card; inside a card it sits flush, its
  // rows on the card's own surface — never a box in a box.
  const framed = useContext(FramedContext)
  const prefs = useContext(TablePrefsContext)
  const stackOnPhone = prefs.stackOnPhone === 'all' || (prefs.stackOnPhone === 'registers' && !dense)
  const tableRef = useRef<HTMLTableElement>(null)
  useStackLabels(tableRef, stackOnPhone)
  const fixed = columns !== undefined
  const pad = dense ? CELL_PAD.dense : CELL_PAD.normal
  // Fixed layout: one line per cell, cut with an ellipsis (`:where` keeps it
  // overridable by a cell's own class, e.g. `whitespace-normal`).
  // Fixed layout: one line per body cell, cut with an ellipsis (`:where`
  // keeps it overridable by a cell's own class, e.g. `whitespace-normal`). A
  // header may wrap between words — it is never cut — and sits on the bottom
  // line, so a one-line header lines up with a two-line one beside it.
  const fixedCells = fixed
    ? 'table-fixed [:where(&_td,&_th)]:overflow-hidden [:where(&_td,&_th)]:text-ellipsis [:where(&_td)]:whitespace-nowrap [&_th]:whitespace-normal [&_th]:align-bottom [&_th]:[text-wrap:balance]'
    : '[&_th]:whitespace-nowrap'
  // Navy is the sidebar's: every table head is light (Prompt 30) — the
  // financial (dense) one as narrow as its figures, without zebra rows.
  const head = dense
    ? '[&_thead_th]:bg-slate-50 [&_thead_th]:text-slate-600 [&_thead_th]:text-caption [&_thead_th]:font-semibold [&_thead_th]:border-slate-200'
    : '[&_thead_th]:bg-slate-50 [&_thead_th]:text-slate-500 [&_thead_th]:text-caption [&_thead_th]:font-semibold [&_thead_th]:border-slate-200'
  const box = (
    <div
      ref={boxRef}
      data-table={id}
      // relative: text for screen readers inside a cell is placed against this
      // box, so it cannot widen the page.
      className={`scrollbar-thin relative overflow-x-auto ${stickyHead ? 'max-h-[calc(100dvh-10rem)] overflow-y-auto [scrollbar-gutter:stable]' : ''} ${
        framed ? 'rounded-md' : 'rounded-lg border border-slate-200/80 bg-white shadow-card'
      } ${stackOnPhone ? `table-stack ${framed ? 'table-stack-flush' : ''}` : ''} ${className}`}
    >
      {id && hidden.length > 0 && <style>{hiddenColumnsCss(id, hidden)}</style>}
      <table
        ref={tableRef}
        style={fixed ? { minWidth: textSizedWidth(tableMinWidth(visibleColumns ?? columns, fillMin), pad, (visibleColumns ?? columns).length) } : undefined}
        onMouseOver={fixed ? titleIfCut : undefined}
        className={`w-full border-collapse ${fixedCells} ${dense ? 'text-small' : 'text-body'} [&_th]:border-b [&_td.num]:whitespace-nowrap [:where(&_th)]:text-left [&_td]:border-b [&_td]:border-slate-100 [:where(&_td)]:align-middle [:where(&_tbody_tr)]:transition-colors [:where(&_tbody_tr:hover)]:bg-accent-50 [&_tbody_tr:last-child_td]:border-b-0 ${head} ${
          dense ? '[&_th]:px-3 [&_th]:py-2 [&_td]:px-3 [&_td]:py-2' : `[&_th]:px-4 [&_td]:px-4 ${DENSITY_CELL[density]}`
        } ${stickyHead ? '[&_thead_th]:sticky [&_thead_th]:top-0 [&_thead_th]:z-[2]' : ''} ${
          freezeFirst
            ? '[&_tr>:first-child]:sticky [&_tr>:first-child]:left-0 [&_tr>:first-child]:z-[1] [&_tbody_tr>td:first-child]:bg-white [&_tbody_tr:hover>td:first-child]:bg-accent-50 [&_thead_tr>th:first-child]:z-[3]'
            : ''
        }`}
      >
        {fixed && (
          <colgroup>
            {columns.map((width, i) => (
              <col key={i} style={width === COL.fill ? undefined : { width: textSizedWidth(width, pad) }} />
            ))}
          </colgroup>
        )}
        {children}
      </table>
    </div>
  )
  if (!yields) return box
  // min-w-0: inside a grid the box scrolls, the page does not.
  return (
    <div className="min-w-0">
      {box}
      <YieldedNote tableRef={tableRef} yielded={yielded} showAll={showAll} onToggle={() => setShowAll((v) => !v)} />
    </div>
  )
}

/** Which of `yields` must give way for every fill column to keep `fillMin`,
 * measured on the table's own box (a sidebar, a side panel and the text size
 * all change it). On a phone rows are cards and nothing gives way. */
function useYieldedColumns(
  box: RefObject<HTMLDivElement | null>,
  columns: readonly ColumnWidth[] | undefined,
  fillMin: string,
  yields: readonly number[] | undefined,
  chosen: readonly number[],
): number[] {
  const [out, setOut] = useState<number[]>([])
  const key = JSON.stringify([columns, fillMin, yields, chosen])
  // The text size changes what fits without changing the box.
  const textScale = useUiTextScaleValue()
  useLayoutEffect(() => {
    const el = box.current
    const [cols, min, order, gone] = JSON.parse(key) as [ColumnWidth[] | null, string, number[] | null, number[]]
    if (!el || !cols || !order) return
    const measure = () => {
      const root = getComputedStyle(document.documentElement)
      const rem = parseFloat(root.fontSize) || 16
      const text = parseFloat(root.getPropertyValue('--ui-text')) || 1
      const phone = document.body.clientWidth < 40 * rem
      const next = phone ? [] : yieldColumns(cols, boxAtFullText(el.clientWidth / rem, text, cols.length - gone.length - order.length, CELL_PAD.normal), min, order, gone)
      setOut((prev) => (prev.join() === next.join() ? prev : next))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [box, key, textScale])
  return out
}

/** Names what gave way, and brings it back (the table then scrolls sideways
 * with its first column in view). */
function YieldedNote({
  tableRef,
  yielded,
  showAll,
  onToggle,
}: {
  tableRef: RefObject<HTMLTableElement | null>
  yielded: readonly number[]
  showAll: boolean
  onToggle: () => void
}) {
  const { t } = useTranslation()
  const [names, setNames] = useState('')
  useEffect(() => {
    const heads = tableRef.current?.tHead?.rows[0]?.cells
    setNames([...yielded].sort((a, b) => a - b).map((i) => (heads?.[i]?.textContent ?? '').trim()).filter(Boolean).join(', '))
  }, [tableRef, yielded])
  if (!yielded.length) return null
  return (
    <p className="flex flex-wrap items-baseline gap-x-2 px-1 pt-2 text-caption text-slate-500">
      {!showAll && <span>{t('ui.table.yielded', { columns: names })}</span>}
      <button type="button" className="font-medium text-accent-700 hover:underline" onClick={onToggle}>
        {t(showAll ? 'ui.table.fitColumns' : 'ui.table.showAllColumns')}
      </button>
    </p>
  )
}

/**
 * The action cell of a table row: its buttons right-aligned in the column
 * reserved for them (`actionsCol`). It does not clip, so a focus ring or an
 * open menu is never cut. `reveal`: the buttons fade in while the row is
 * hovered or focused — by OPACITY, never display, so their space is always
 * taken and nothing in the row moves; they stay reachable by keyboard.
 */
export function RowActions({ children, reveal = false }: { children: ReactNode; reveal?: boolean }) {
  return (
    <td data-actions className="!overflow-visible">
      <div
        className={`flex items-center justify-end gap-2 ${
          reveal
            ? 'opacity-0 transition-opacity focus-within:opacity-100 phone:opacity-100 [tr:focus-within>td>&]:opacity-100 [tr:hover>td>&]:opacity-100'
            : ''
        }`}
        // A click on an action must not also open the row.
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </td>
  )
}

// ---------------------------------------------------------------------------
// Spinner / loading row
// ---------------------------------------------------------------------------

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-12 text-body text-slate-500" role="status">
      <span className="size-4 animate-spin rounded-full border-2 border-accent-100 border-t-accent-500" />
      {label}
    </div>
  )
}

/** Shimmer placeholder for content that is loading. */
export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-md bg-slate-200/70 ${className}`} />
}
