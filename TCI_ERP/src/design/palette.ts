/**
 * The colour system (Prompt 30, docs/design-research-2026-10.md): every ramp
 * is built in OKLCH with ten steps (50 … 900), and every step of every hue
 * has the SAME WCAG relative luminance (`STEP_LUMINANCE`) — so a pair that
 * passes for one hue passes for all, and the pairing rule holds by
 * construction:
 *
 *   * text: steps at least 5 apart (≥ 4.5 : 1);
 *   * icons, large text, graphics: steps at least 4 apart (≥ 3 : 1);
 *   * white and the page canvas count as step 50.
 *
 * Each step's lightness is solved for that luminance at the step's chroma
 * (gamut-mapped), so the ramps stay as vivid as sRGB allows while the
 * contrast is exact. `contrast.test.ts` proves the rule for every ramp, and
 * `tokens.test.ts` keeps `tokens.css` (the Tailwind `@theme`) generated from
 * this file — edit here, then `npm run design:tokens`.
 */

import { contrast, cssOklch, hexToOklch, luminance, oklchToHex } from './oklch.ts'

export const STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900] as const
export type Step = (typeof STEPS)[number]

/** The target relative luminance of each step (index = position in STEPS).
 * Chosen so that (Yᵢ + 0.05) / (Yᵢ₊₅ + 0.05) ≥ 4.5 and
 * (Yᵢ + 0.05) / (Yᵢ₊₄ + 0.05) ≥ 3 for every i. */
export const STEP_LUMINANCE = [0.955, 0.885, 0.76, 0.58, 0.26, 0.16, 0.112, 0.073, 0.044, 0.015] as const

/** How much of a ramp's peak chroma each step carries: tints and shades
 * quieter, the middle vivid. */
const CHROMA_SHAPE = [0.12, 0.3, 0.55, 0.8, 1, 1, 0.92, 0.82, 0.7, 0.58] as const

interface RampSpec {
  /** OKLCH hue in degrees. */
  hue: number
  /** Peak chroma (reached at steps 400–500 when sRGB allows). */
  chroma: number
  /** What the ramp is for — shown on the token page and in DESIGN.md. */
  role: string
}

/** The ramps. Class names: `slate` is the cool NEUTRAL (the Tailwind name
 * is kept so the existing classes re-colour), `accent` the cobalt BRAND,
 * `sky` the secondary brand blue of the «TCI» logo. */
export const RAMP_SPECS = {
  slate: { hue: 262, chroma: 0.026, role: 'neutral — backgrounds, text, borders' },
  accent: { hue: 266, chroma: 0.15, role: 'brand periwinkle — primary actions, selection, links' },
  sky: { hue: 232, chroma: 0.11, role: 'secondary brand — focus, highlights, chart accents' },
  success: { hue: 160, chroma: 0.11, role: 'semantic — success, growth, approved' },
  warning: { hue: 70, chroma: 0.12, role: 'semantic — warning, attention, due soon' },
  danger: { hue: 22, chroma: 0.15, role: 'semantic — error, loss, overdue, declined' },
  info: { hue: 245, chroma: 0.11, role: 'semantic — information, neutral notice' },
  violet: { hue: 300, chroma: 0.12, role: 'data — categorical' },
  teal: { hue: 190, chroma: 0.1, role: 'data — categorical' },
  magenta: { hue: 345, chroma: 0.12, role: 'data — categorical' },
} as const satisfies Record<string, RampSpec>

export type RampName = keyof typeof RAMP_SPECS
export type Ramp = Record<Step, string>

/** The darkest-to-lightest search for the lightness that gives a target
 * luminance at a chroma and hue. */
function solveStep(targetY: number, chroma: number, hue: number): string {
  let lo = 0
  let hi = 1
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2
    if (luminance(oklchToHex({ l: mid, c: chroma, h: hue })) < targetY) lo = mid
    else hi = mid
  }
  return oklchToHex({ l: (lo + hi) / 2, c: chroma, h: hue })
}

export function buildRamp(spec: Pick<RampSpec, 'hue' | 'chroma'>): Ramp {
  return Object.fromEntries(
    STEPS.map((step, i) => [step, solveStep(STEP_LUMINANCE[i], spec.chroma * CHROMA_SHAPE[i], spec.hue)]),
  ) as Ramp
}

export const RAMPS: Record<RampName, Ramp> = Object.fromEntries(
  Object.entries(RAMP_SPECS).map(([name, spec]) => [name, buildRamp(spec)]),
) as Record<RampName, Ramp>

/** The page canvas: a faint cool grey between neutral 50 and 100, light
 * enough that neutral 500 still reads at 4.5 : 1 on it (checked). */
export const CANVAS = solveStep(0.93, RAMP_SPECS.slate.chroma * 0.2, RAMP_SPECS.slate.hue)

// ---------------------------------------------------------------------------
// The grade scale A1 → D3: diverging teal → green → yellow → amber → red. Each
// grade has a TINT (badge background, step 100), a LINE (the badge's
// hairline, step 200), a SOLID (bars, dots, chart marks, step 400 — ≥ 3 : 1
// on white), an INK (text on the tint or on white, step 600 — ≥ 4.5 : 1 on
// both) and a DEEP ink (the pastel badge's text, step 700 — ≥ 7 : 1 on the
// tint).
// ---------------------------------------------------------------------------

export const GRADE_SPECS = {
  A1: { hue: 185, chroma: 0.1 },
  A2: { hue: 168, chroma: 0.105 },
  A3: { hue: 150, chroma: 0.11 },
  B1: { hue: 125, chroma: 0.115 },
  B2: { hue: 98, chroma: 0.12 },
  C1: { hue: 76, chroma: 0.125 },
  C2: { hue: 56, chroma: 0.135 },
  D1: { hue: 38, chroma: 0.145 },
  D2: { hue: 22, chroma: 0.155 },
  D3: { hue: 2, chroma: 0.155 },
} as const

export type GradeKey = keyof typeof GRADE_SPECS

export interface GradeColors {
  tint: string
  line: string
  solid: string
  ink: string
  deep: string
}

export const GRADE_COLORS: Record<GradeKey, GradeColors> = Object.fromEntries(
  Object.entries(GRADE_SPECS).map(([grade, spec]) => {
    const ramp = buildRamp(spec)
    return [grade, { tint: ramp[100], line: ramp[200], solid: ramp[400], ink: ramp[600], deep: ramp[700] }]
  }),
) as Record<GradeKey, GradeColors>

// ---------------------------------------------------------------------------
// Policyholder tiers (0094): bronze, silver, gold, platinum — a TINT (badge
// background, step 100), a LINE (hairline, step 200), a SOLID (the medal,
// step 400) and an INK (text, step 700 — ≥ 7 : 1 on the tint).
// ---------------------------------------------------------------------------

export const TIER_SPECS = {
  bronze: { hue: 50, chroma: 0.11 },
  silver: { hue: 250, chroma: 0.02 },
  gold: { hue: 88, chroma: 0.15 },
  platinum: { hue: 285, chroma: 0.07 },
} as const

export type TierKey = keyof typeof TIER_SPECS

export interface TierColors {
  tint: string
  line: string
  solid: string
  ink: string
}

export const TIER_COLORS: Record<TierKey, TierColors> = Object.fromEntries(
  Object.entries(TIER_SPECS).map(([tier, spec]) => {
    const ramp = buildRamp(spec)
    return [tier, { tint: ramp[100], line: ramp[200], solid: ramp[400], ink: ramp[700] }]
  }),
) as Record<TierKey, TierColors>

// ---------------------------------------------------------------------------
// Data palettes
// ---------------------------------------------------------------------------

/** Categorical series in a fixed order chosen so that neighbours differ in
 * hue by at least ~60°: navy, amber, teal, magenta, sky, success, violet,
 * danger. All at step 400 (≥ 3 : 1 on white). */
export const CATEGORICAL: readonly string[] = [
  RAMPS.accent[400],
  RAMPS.warning[400],
  RAMPS.teal[400],
  RAMPS.magenta[400],
  RAMPS.sky[400],
  RAMPS.success[400],
  RAMPS.violet[400],
  RAMPS.danger[400],
]

/** Sequential (magnitude): one hue, light to dark — the sky ramp 100 … 900. */
export const SEQUENTIAL: readonly string[] = STEPS.slice(1).map((s) => RAMPS.sky[s])

// ---------------------------------------------------------------------------
// The pairing rule
// ---------------------------------------------------------------------------

export const TEXT_MIN = 4.5
export const GRAPHIC_MIN = 3

/** The smallest contrast any two steps `distance` apart reach, over every
 * ramp (and the canvas and white as step 50). */
export function worstContrastAt(distance: number): { ratio: number; where: string } {
  let worst = { ratio: Infinity, where: '' }
  for (const [name, ramp] of Object.entries(RAMPS)) {
    for (let i = 0; i + distance < STEPS.length; i++) {
      const pairs: [string, string, string][] = [[ramp[STEPS[i]], ramp[STEPS[i + distance]], `${name}-${STEPS[i]}/${STEPS[i + distance]}`]]
      if (i === 0) {
        pairs.push(['#ffffff', ramp[STEPS[distance]], `white/${name}-${STEPS[distance]}`])
        pairs.push([CANVAS, ramp[STEPS[distance]], `canvas/${name}-${STEPS[distance]}`])
      }
      for (const [a, b, where] of pairs) {
        const ratio = contrast(a, b)
        if (ratio < worst.ratio) worst = { ratio, where }
      }
    }
  }
  return worst
}

// ---------------------------------------------------------------------------
// Type, space, radius, elevation, motion
// ---------------------------------------------------------------------------

/** The type scale: 12 / 13 / 14 / 16 / 20 / 26 / 32 px, in rem (the zoom
 * multiplies them with everything else — 0076; the text size multiplies
 * them alone — 0081, `textSized`; on a screen «100 %» is TEXT_BASE of
 * these, uiScale.ts; paper keeps these). Name → [size, line height]. */
export const TYPE_SCALE = {
  caption: ['0.75rem', '1rem'],
  small: ['0.8125rem', '1.125rem'],
  body: ['0.875rem', '1.25rem'],
  lead: ['1rem', '1.5rem'],
  title: ['1.25rem', '1.75rem'],
  headline: ['1.625rem', '2rem'],
  display: ['2rem', '2.25rem'],
} as const

/** A type token at the person's text size: `--ui-text` is set on <html>
 * (1 = as designed; uiScale.ts). */
export function textSized(size: string): string {
  return `calc(${size} * var(--ui-text, 1))`
}

/** The spacing steps a layout may use (4 px grid; 2 px only for hairline
 * offsets). Tailwind's own spacing unit stays 0.25rem. */
export const SPACING_STEPS = [0.5, 1, 2, 3, 4, 5, 6, 8, 10, 12, 14, 16, 20] as const

export const RADII = { sm: '0.375rem', md: '0.625rem', lg: '1rem', xl: '1.5rem' } as const

/** Fewer shadows: a hairline lift at rest, a soft one for overlays. */
export const SHADOWS = {
  card: '0 1px 2px 0 rgb(71 85 130 / 0.04)',
  pop: '0 16px 40px -12px rgb(71 85 130 / 0.22)',
} as const

/** Motion (IBM Carbon): productive for task work, expressive for rare
 * moments. Easings: standard, entrance (ease-out), exit (ease-in). */
export const MOTION = {
  durations: {
    'fast-01': '70ms',
    'fast-02': '110ms',
    'moderate-01': '150ms',
    'moderate-02': '240ms',
    'slow-01': '400ms',
  },
  easings: {
    'productive-standard': 'cubic-bezier(0.2, 0, 0.38, 0.9)',
    'productive-entrance': 'cubic-bezier(0, 0, 0.38, 0.9)',
    'productive-exit': 'cubic-bezier(0.2, 0, 1, 0.9)',
    'expressive-standard': 'cubic-bezier(0.4, 0.14, 0.3, 1)',
    'expressive-entrance': 'cubic-bezier(0, 0, 0.3, 1)',
    'expressive-exit': 'cubic-bezier(0.4, 0.14, 1, 1)',
  },
} as const

// ---------------------------------------------------------------------------
// Aliases kept for the existing classes (pos / neg / warn)
// ---------------------------------------------------------------------------

export const ALIASES: Record<string, string> = {
  'pos-50': RAMPS.success[50],
  'pos-500': RAMPS.success[500],
  'neg-50': RAMPS.danger[50],
  'neg-500': RAMPS.danger[500],
  'neg-600': RAMPS.danger[600],
  'warn-50': RAMPS.warning[50],
  'warn-500': RAMPS.warning[500],
  // The earlier brand names, now pointing into the system.
  'brand-navy': RAMPS.accent[800],
  'brand-blue': RAMPS.sky[400],
  'brand-orange': GRADE_COLORS.C2.solid,
  'brand-amber': RAMPS.warning[300],
  ink: RAMPS.slate[800],
  'ink-muted': RAMPS.slate[600],
}

// ---------------------------------------------------------------------------
// Colour themes and dark mode (owner, 2026-10-27; migration 0082)
// ---------------------------------------------------------------------------

/**
 * The colour themes a person may choose. A theme re-hues the BRAND ramp
 * (`accent`) and the secondary ramp (`sky`: links, focus, highlights, the
 * sequential data palette); every other ramp — the neutral, the semantic
 * colours, the grade scale — stays. Every step keeps its luminance, so every
 * pair that passes in blue passes in every theme (contrast.test.ts).
 */
export const THEMES = {
  blue: { accent: RAMP_SPECS.accent, sky: RAMP_SPECS.sky },
  salad: { accent: { hue: 138, chroma: 0.1 }, sky: { hue: 150, chroma: 0.09 } },
  teal: { accent: { hue: 200, chroma: 0.085 }, sky: { hue: 215, chroma: 0.09 } },
  plum: { accent: { hue: 330, chroma: 0.09 }, sky: { hue: 305, chroma: 0.1 } },
  graphite: { accent: { hue: 255, chroma: 0.02 }, sky: { hue: 232, chroma: 0.08 } },
} as const satisfies Record<string, Record<'accent' | 'sky', Pick<RampSpec, 'hue' | 'chroma'>>>

export type ThemeName = keyof typeof THEMES
export const THEME_NAMES = Object.keys(THEMES) as ThemeName[]
export const DEFAULT_THEME: ThemeName = 'blue'

/** The menu and the top bar: a pale tint of the theme's own colour. */
function frameTint(theme: ThemeName): string {
  const { hue, chroma } = THEMES[theme].accent
  return solveStep(0.865, Math.min(chroma * 0.14, 0.018), hue)
}

/** The veil under a dialog: a soft slate, in every theme and mode. */
const SCRIM = '#3a4158'

/** Every colour token (the `--color-*` name without the prefix) of a theme
 * in light mode, as hex. `blue` is what the @theme block declares. */
export function colorTokens(theme: ThemeName): Record<string, string> {
  const ramps: Record<RampName, Ramp> = {
    ...RAMPS,
    accent: buildRamp(THEMES[theme].accent),
    sky: buildRamp(THEMES[theme].sky),
  }
  const out: Record<string, string> = { white: '#ffffff', black: '#000000', canvas: CANVAS }
  for (const [name, ramp] of Object.entries(ramps)) for (const step of STEPS) out[`${name}-${step}`] = ramp[step]
  for (const [alias, hex] of Object.entries(ALIASES)) out[alias] = hex
  // The veil under a dialog or a drawer: the theme's navy, in either mode.
  out.scrim = SCRIM
  out.frame = frameTint(theme)
  out['brand-navy'] = ramps.accent[800]
  out['brand-blue'] = ramps.sky[400]
  for (const [grade, colors] of Object.entries(GRADE_COLORS)) {
    const key = grade.toLowerCase()
    out[`grade-${key}-tint`] = colors.tint
    out[`grade-${key}-line`] = colors.line
    out[`grade-${key}`] = colors.solid
    out[`grade-${key}-ink`] = colors.ink
    out[`grade-${key}-deep`] = colors.deep
  }
  ;(['A1', 'B1', 'B2', 'C2', 'D2'] as const).forEach((g, i) => (out[`scale-${i + 1}`] = GRADE_COLORS[g].solid))
  for (const [tier, colors] of Object.entries(TIER_COLORS)) {
    out[`tier-${tier}-tint`] = colors.tint
    out[`tier-${tier}-line`] = colors.line
    out[`tier-${tier}`] = colors.solid
    out[`tier-${tier}-ink`] = colors.ink
  }
  const categorical = [ramps.accent[400], ...CATEGORICAL.slice(1, 4), ramps.sky[400], ...CATEGORICAL.slice(5)]
  categorical.forEach((hex, i) => (out[`data-${i + 1}`] = hex))
  STEPS.slice(1).forEach((s, i) => (out[`seq-${i + 1}`] = ramps.sky[s]))
  return out
}

/** The dark card surface (what white becomes) and the dark page canvas —
 * darker still, so a card lifts off the page. */
export const DARK_SURFACE_Y = 0.0145
export const DARK_CANVAS_Y = 0.0085
const DARK_FRAME_Y = 0.011
/** Dark mode stretches every contrast a little (ratio^1.02: 3.00 → 3.07,
 * 4.50 → 4.64), so the rounding of a colour to 8 bits near black never takes
 * a pair below its threshold. */
export const DARK_STRETCH = 1.02

/** A colour reflected in contrast space: the same hue and chroma at the
 * luminance that mirrors its contrast with white as contrast with a surface
 * of luminance `surfaceY` — (Y′ + 0.05) = (S + 0.05) · (1.05 / (Y + 0.05))^k.
 * Any two colours keep (with k > 1, slightly gain) their contrast with each
 * other, so every pair the light design passes, the reflection passes. */
export function reflectColor(hex: string, surfaceY: number, stretch: number): string {
  const y = luminance(hex)
  const target = Math.min(1, (surfaceY + 0.05) * Math.pow(1.05 / (y + 0.05), stretch) - 0.05)
  const { c, h } = hexToOklch(hex)
  // Near black a faint tint reads as brown-grey: keep the surface's blue in it.
  return solveStep(target, target < 0.05 && c < 0.026 ? 0.026 : c, Number.isFinite(h) ? h : 262)
}

/** A colour's dark-mode counterpart: white becomes the dark card surface. S
 * is low enough that the darkest step (Y 0.015) lands on white without
 * clamping. */
export function darkCounterpart(hex: string): string {
  return reflectColor(hex, DARK_SURFACE_Y, DARK_STRETCH)
}

/** Every colour token of a theme in dark mode. Black stays black (the
 * overlay under a dialog); the canvas sits under the cards. */
export function darkColorTokens(theme: ThemeName): Record<string, string> {
  const light = colorTokens(theme)
  const out: Record<string, string> = {}
  for (const [name, hex] of Object.entries(light)) out[name] = darkCounterpart(hex)
  out.black = '#000000'
  out.scrim = light.scrim
  out.frame = solveStep(DARK_FRAME_Y, RAMP_SPECS.slate.chroma * 1.2, 262)
  // Page and cards are a soft blue-grey, never black.
  out.white = solveStep(DARK_SURFACE_Y, RAMP_SPECS.slate.chroma * 1.2, 262)
  out.canvas = solveStep(DARK_CANVAS_Y, RAMP_SPECS.slate.chroma * 1.2, 262)
  return out
}

/** Eye care (0108): what the white page becomes — a dimmer, warm paper, as an
 * e-reader's or the system's night light. */
export const EYE_CARE_Y = 0.83
const EYE_CARE_WARMTH = [1, 0.91, 0.75] as const

/** A colour under a warm light: less blue, at the luminance `y`. */
function warm(hex: string, y: number): string {
  const n = Number.parseInt(hex.slice(1), 16)
  const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  const enc = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)
  const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v, i) => enc(lin(v / 255) * EYE_CARE_WARMTH[i]))
  const { c, h } = hexToOklch(`#${rgb.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`)
  return solveStep(y, c, Number.isFinite(h) ? h : 0)
}

/** Every colour of a theme and mode, warmer. In light mode the whole range is
 * dimmed so that any two colours keep their contrast; in dark mode, dim
 * already, only the light colours lose their glare. */
export function eyeCareTokens(theme: ThemeName, mode: 'light' | 'dark'): Record<string, string> {
  const base = mode === 'light' ? colorTokens(theme) : darkColorTokens(theme)
  const out: Record<string, string> = {}
  for (const [name, hex] of Object.entries(base)) {
    const y = luminance(hex)
    out[name] = warm(
      hex,
      mode === 'light' ? Math.max(0, (EYE_CARE_Y + 0.05) / Math.pow(1.05 / (y + 0.05), 1.01) - 0.05) : Math.min(y, 0.86),
    )
  }
  out.black = base.black
  out.scrim = base.scrim
  return out
}

/** The tokens of `next` that differ from `base` (what a theme block declares). */
function changed(base: Record<string, string>, next: Record<string, string>): [string, string][] {
  return Object.entries(next).filter(([name, hex]) => base[name] !== hex)
}

function block(selector: string, entries: [string, string][], extra: string[] = []): string[] {
  return [`${selector} {`, ...extra.map((l) => `  ${l}`), ...entries.map(([n, hex]) => `  --color-${n}: ${hex};`), '}']
}

/**
 * The theme and mode rules, after the @theme block: `data-theme` and
 * `data-mode` on <html> (uiTheme.ts) choose them. Dark mode is for the
 * SCREEN only — paper is always light, and a document shown on screen
 * (`data-paper`: the risk report on the Overview tab, a contract) looks like
 * the paper it prints as. `data-eye` adds the warm eye care colours to any
 * theme and mode; a document on screen follows them, print does not.
 */
export function renderThemeCss(): string[] {
  const base = colorTokens(DEFAULT_THEME)
  const baseDark = darkColorTokens(DEFAULT_THEME)
  const lines: string[] = ['', '/* Colour themes (uiTheme.ts, 0082): the brand and secondary ramps re-hued. */']
  for (const theme of THEME_NAMES) {
    if (theme === DEFAULT_THEME) continue
    lines.push(...block(`:root[data-theme='${theme}']`, changed(base, colorTokens(theme))))
  }
  lines.push('', '/* Dark mode: every colour at the same contrast against the dark surface. */', '@media screen {')
  const inner: string[] = []
  inner.push(...block(":root[data-mode='dark']", Object.entries(baseDark), ['color-scheme: dark;']))
  for (const theme of THEME_NAMES) {
    if (theme === DEFAULT_THEME) continue
    inner.push(...block(`:root[data-mode='dark'][data-theme='${theme}']`, changed(baseDark, darkColorTokens(theme))))
  }
  inner.push('/* Paper keeps its light colours in dark mode and')
  inner.push('   takes its own text colour, since <body> passes a computed one down. */')
  inner.push(
    ...block(":root[data-mode='dark'] [data-paper]", Object.entries(base), ['color-scheme: light;']),
  )
  inner.push(...block(":root[data-mode='dark'] [data-paper]", [], ['color: var(--color-slate-900);']))
  for (const theme of THEME_NAMES) {
    if (theme === DEFAULT_THEME) continue
    inner.push(
      ...block(
        `:root[data-mode='dark'][data-theme='${theme}'] [data-paper]`,
        changed(base, colorTokens(theme)),
      ),
    )
  }
  inner.push('/* Eye care (0108): warmer and dimmer, at the same contrast. */')
  const eye = (theme: ThemeName, mode: 'light' | 'dark') => {
    const all = Object.entries(eyeCareTokens(theme, mode))
    return theme === DEFAULT_THEME ? all : changed(eyeCareTokens(DEFAULT_THEME, mode), eyeCareTokens(theme, mode))
  }
  for (const theme of [DEFAULT_THEME, ...THEME_NAMES.filter((t) => t !== DEFAULT_THEME)]) {
    const at = theme === DEFAULT_THEME ? '' : `[data-theme='${theme}']`
    inner.push(...block(`:root[data-eye='on']${at}`, eye(theme, 'light')))
    inner.push(...block(`:root[data-mode='dark'][data-eye='on']${at}`, eye(theme, 'dark')))
    inner.push(...block(`:root[data-mode='dark'][data-eye='on']${at} [data-paper]`, eye(theme, 'light')))
  }
  lines.push(...inner.map((l) => (l ? `  ${l}` : l)), '}')
  return lines
}

// ---------------------------------------------------------------------------
// The generated @theme
// ---------------------------------------------------------------------------

export function renderTokensCss(): string {
  const lines: string[] = [
    '/* GENERATED by src/design/palette.ts — do not edit; run `npm run design:tokens`. */',
    '/* Values in sRGB hex; the OKLCH each was solved from is in the comment. */',
    '@theme {',
    '  /* Tailwind\'s own palettes are not part of this system. */',
    '  --color-*: initial;',
    '  --color-white: #ffffff;',
    '  --color-black: #000000;',
    '  --color-transparent: transparent;',
    '  --color-current: currentColor;',
    `  --color-canvas: ${CANVAS};`,
    `  --color-scrim: ${SCRIM};`,
    `  --color-frame: ${frameTint(DEFAULT_THEME)};`,
  ]
  for (const [name, ramp] of Object.entries(RAMPS)) {
    lines.push(`  /* ${name}: ${RAMP_SPECS[name as RampName].role} */`)
    for (const step of STEPS) {
      lines.push(`  --color-${name}-${step}: ${ramp[step]}; /* ${cssOklch(hexToOklch(ramp[step]))} */`)
    }
  }
  lines.push('  /* Aliases of the earlier names (positive / negative / warning). */')
  for (const [alias, hex] of Object.entries(ALIASES)) lines.push(`  --color-${alias}: ${hex};`)
  lines.push('  /* The grade scale A1 → D3: tint, line, solid, ink, deep. */')
  for (const [grade, colors] of Object.entries(GRADE_COLORS)) {
    const key = grade.toLowerCase()
    lines.push(`  --color-grade-${key}-tint: ${colors.tint};`)
    lines.push(`  --color-grade-${key}-line: ${colors.line};`)
    lines.push(`  --color-grade-${key}: ${colors.solid};`)
    lines.push(`  --color-grade-${key}-ink: ${colors.ink};`)
    lines.push(`  --color-grade-${key}-deep: ${colors.deep};`)
  }
  lines.push('  /* The five-colour presentation gauge (ratingScale.ts) reads the grade solids. */')
  ;(['A1', 'B1', 'B2', 'C2', 'D2'] as const).forEach((g, i) => lines.push(`  --color-scale-${i + 1}: ${GRADE_COLORS[g].solid};`))
  lines.push('  /* Policyholder tiers (0094): tint, line, solid, ink. */')
  for (const [tier, colors] of Object.entries(TIER_COLORS)) {
    lines.push(`  --color-tier-${tier}-tint: ${colors.tint};`)
    lines.push(`  --color-tier-${tier}-line: ${colors.line};`)
    lines.push(`  --color-tier-${tier}: ${colors.solid};`)
    lines.push(`  --color-tier-${tier}-ink: ${colors.ink};`)
  }
  lines.push('  /* The theme picker\'s swatches: each theme\'s brand colour (fixed in every theme and mode). */')
  for (const theme of THEME_NAMES) lines.push(`  --color-swatch-${theme}: ${buildRamp(THEMES[theme].accent)[600]};`)
  lines.push('  /* Data palettes. */')
  CATEGORICAL.forEach((hex, i) => lines.push(`  --color-data-${i + 1}: ${hex};`))
  SEQUENTIAL.forEach((hex, i) => lines.push(`  --color-seq-${i + 1}: ${hex};`))
  lines.push('')
  lines.push('  /* The person\'s text size (uiScale.ts, 0081) multiplies the type only. */')
  for (const [name, [size, lineHeight]] of Object.entries(TYPE_SCALE)) {
    lines.push(`  --text-${name}: ${textSized(size)};`)
    lines.push(`  --text-${name}--line-height: ${textSized(lineHeight)};`)
  }
  lines.push('')
  for (const [name, value] of Object.entries(RADII)) lines.push(`  --radius-${name}: ${value};`)
  for (const [name, value] of Object.entries(SHADOWS)) lines.push(`  --shadow-${name}: ${value};`)
  lines.push('')
  for (const [name, value] of Object.entries(MOTION.durations)) lines.push(`  --duration-${name}: ${value};`)
  for (const [name, value] of Object.entries(MOTION.easings)) lines.push(`  --ease-${name}: ${value};`)
  lines.push('  /* Every `transition-*` utility is productive by default. */')
  lines.push(`  --default-transition-duration: ${MOTION.durations['fast-02']};`)
  lines.push(`  --default-transition-timing-function: ${MOTION.easings['productive-standard']};`)
  lines.push('}')
  lines.push(...renderThemeCss())
  return `${lines.join('\n')}\n`
}

/** Hex → WCAG luminance, re-exported for the token page. */
export { contrast, luminance }
