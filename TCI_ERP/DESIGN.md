# TCI ERP Design System

A PALE, CALM FRAME around a white sheet of work (owner, 2026-12-25: softer
colours, fewer details, larger text). The menu, the top bar and the band of
each screen are a pale tint of the theme (`--color-frame`) with dark text on
it; cards are white and slightly translucent over the band; the darkest text is
a soft slate, never black. Cool neutrals, one accent, semantic colour only for
status, the grade scale as the signature colour, one face (Inter) for
everything. Implemented with Tailwind CSS v4; tokens are generated from
`src/design/palette.ts` into `src/design/tokens.css`.

**The name is neutral.** The wordmark, the copyright
line and the (optional, currently empty) legal block come from
`src/lib/brand.ts` — "TCI ERP". No insurer's or vendor's name appears on a
screen, a report, the page title or a placeholder; re-brand by editing that
one file.

## Tokens

Since Prompt 30 (`docs/design-research-2026-10.md`) every token is
GENERATED: `src/design/palette.ts` is the source, `npm run design:tokens`
writes `src/design/tokens.css` (the Tailwind `@theme`, imported first by
`src/index.css`), and `tokens.test.ts` fails while the two disagree. Tailwind's
own colour palettes are switched off (`--color-*: initial`): a class can only
name a colour of this system. The admin page **Admin › Design tokens**
(`/admin/tokens`) shows every token with its contrast.

### Colour

Four layers — neutrals (≈ 90 % of pixels), brand, semantic, data — built as
**OKLCH ramps of ten steps (50 … 900)**. At every step all hues have the SAME
WCAG relative luminance (`STEP_LUMINANCE`), so the **pairing rule** holds by
construction and a pair needs no case-by-case check:

* **text**: steps at least **5 apart** (≥ 4.5 : 1);
* **icons, large text, graphics**: steps at least **4 apart** (≥ 3 : 1);
* white and the canvas count as step 50 (so text on a card is step ≥ 500, an
  icon step ≥ 400; on a 100 tint text is step ≥ 600).

| Ramp (class name) | Role |
|---|---|
| `slate` | **neutral**, a cool grey (the Tailwind name is kept so the classes re-colour) |
| `accent` | **cobalt** — primary actions, selection, page titles, key figures, links in running text |
| `sky` | **secondary brand** from the «TCI» logo — focus rings, the one call-to-action (`Button variant="accent"`), highlights |
| `success` / `warning` / `danger` / `info` | **semantic** only — never decorative. `pos` / `warn` / `neg` are aliases of their 500 (and 50) steps |
| `violet`, `teal`, `magenta` | data series only |

Page canvas `canvas` (between neutral 50 and 100, neutral 500 reads at
≥ 4.5 : 1 on it); cards white. The frame's ink is the menu's and the bands': table heads are light.

**The grade scale A1 → D3** is the signature colour: a diverging teal → green →
yellow → amber → red → crimson, each grade with a **tint** (badge background), a
**solid** (bars, dots, chart marks; ≥ 3 : 1 on white) and an **ink** (text,
≥ 4.5 : 1 on the tint and on white) — `grade-a1-tint`, `grade-a1`,
`grade-a1-ink` … `grade-d3-ink`. The five-colour rating gauge reads the grade
solids (`scale-1` … `scale-5`).

**Data**: `data-1` … `data-8` categorical in a fixed order (neighbours differ
in hue); `seq-1` … `seq-9` sequential (one hue) for magnitude.

**Accent budget**: at most one saturated accent area per viewport besides
status signals — the primary button, the selected row or a highlighted figure,
not all three. Every saturated use is listed with its meaning in
`docs/colour-audit-2026-10.md`.

**Guard**: `src/design/contrast.test.ts` checks the palette rule AND every
text / icon colour class in the code against the surface it sits on (its own
background, else white and the canvas, or the dark surface for light text),
alpha blended — 4.5 : 1 for text, 3 : 1 for icons and large text.

| Ramp | 50 | 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900 |
|---|---|---|---|---|---|---|---|---|---|---|
| `slate` | #fafaf9<br>oklch(98.5% 0.001 106.4) | #f3f1ef<br>oklch(95.9% 0.003 67.8) | #e5e2de<br>oklch(91.4% 0.006 75.4) | #cdc8c2<br>oklch(83.5% 0.010 72.6) | #908b84<br>oklch(63.9% 0.012 76.6) | #746f68<br>oklch(54.4% 0.012 76.5) | #635d58<br>oklch(48.2% 0.011 62.4) | #504c47<br>oklch(41.9% 0.010 73.6) | #3e3a37<br>oklch(35.1% 0.008 59.4) | #23211e<br>oklch(24.9% 0.006 78.2) |
| `accent` | #f6fbff<br>oklch(98.5% 0.008 241.7) | #e9f3ff<br>oklch(96.0% 0.019 252.9) | #cce4ff<br>oklch(91.0% 0.045 251.4) | #9dcdff<br>oklch(83.2% 0.087 249.9) | #4690d7<br>oklch(63.8% 0.130 249.7) | #2772b7<br>oklch(54.1% 0.130 250.2) | #1b609e<br>oklch(48.0% 0.120 250.2) | #124f84<br>oklch(41.9% 0.106 249.9) | #0a3c68<br>oklch(35.0% 0.092 250.5) | #002240<br>oklch(24.7% 0.069 249.3) |
| `sky` | #f5fbff<br>oklch(98.5% 0.008 236.6) | #e2f5ff<br>oklch(95.9% 0.024 230.4) | #bfe8ff<br>oklch(90.9% 0.053 232.7) | #7bd3ff<br>oklch(82.8% 0.105 231.7) | #0095c9<br>oklch(62.9% 0.129 232.2) | #0078a2<br>oklch(53.8% 0.109 231.7) | #00658a<br>oklch(47.6% 0.098 232.4) | #005371<br>oklch(41.5% 0.084 231.4) | #004059<br>oklch(34.9% 0.072 232.3) | #002433<br>oklch(24.4% 0.049 230.6) |
| `success` | #effef3<br>oklch(98.3% 0.021 154.1) | #d6fbe1<br>oklch(95.5% 0.052 154.7) | #acf1c4<br>oklch(90.0% 0.093 155.5) | #73dd9c<br>oklch(81.7% 0.136 155.0) | #00a05b<br>oklch(62.0% 0.153 154.9) | #008048<br>oklch(52.7% 0.130 155.1) | #006c3c<br>oklch(46.7% 0.115 155.1) | #005830<br>oklch(40.4% 0.100 155.2) | #004624<br>oklch(34.6% 0.086 154.5) | #002712<br>oklch(24.0% 0.059 155.0) |
| `warning` | #fff9f4<br>oklch(98.5% 0.009 62.6) | #fff0df<br>oklch(96.2% 0.028 71.0) | #ffdcb6<br>oklch(91.4% 0.063 69.2) | #ffbb69<br>oklch(83.9% 0.126 69.8) | #c37c00<br>oklch(64.6% 0.140 70.0) | #9c6300<br>oklch(54.9% 0.118 70.6) | #855300<br>oklch(48.7% 0.106 69.9) | #6d4300<br>oklch(42.2% 0.092 69.7) | #553400<br>oklch(35.7% 0.077 70.8) | #311c00<br>oklch(24.8% 0.054 70.9) |
| `danger` | #fff9f8<br>oklch(98.6% 0.007 28.8) | #ffeeec<br>oklch(96.2% 0.019 25.6) | #ffdad4<br>oklch(91.8% 0.042 28.8) | #ffb6ad<br>oklch(84.2% 0.087 26.9) | #fe4741<br>oklch(66.4% 0.220 27.0) | #db1c22<br>oklch(57.0% 0.220 27.0) | #bd0916<br>oklch(50.5% 0.202 27.0) | #9d000e<br>oklch(43.8% 0.178 26.9) | #7e0008<br>oklch(37.3% 0.152 27.2) | #4b0003<br>oklch(26.0% 0.106 26.9) |
| `info` | #f8faff<br>oklch(98.5% 0.007 268.5) | #ebf3ff<br>oklch(96.2% 0.018 258.4) | #d2e3ff<br>oklch(91.2% 0.043 260.4) | #acc9ff<br>oklch(83.4% 0.083 262.7) | #5589ed<br>oklch(64.2% 0.160 262.2) | #396ccd<br>oklch(54.8% 0.160 261.8) | #2e5ab1<br>oklch(48.5% 0.147 262.2) | #234994<br>oklch(42.2% 0.131 262.2) | #193876<br>oklch(35.6% 0.113 262.3) | #061e4d<br>oklch(25.1% 0.092 261.7) |
| `violet` | #fbf9ff<br>oklch(98.5% 0.008 301.4) | #f4efff<br>oklch(96.1% 0.022 300.2) | #e8dcff<br>oklch(91.5% 0.049 301.1) | #d4bdff<br>oklch(84.0% 0.094 300.4) | #a274e8<br>oklch(65.5% 0.171 300.0) | #8657c8<br>oklch(56.2% 0.170 300.2) | #7248ad<br>oklch(49.9% 0.156 300.0) | #5e3990<br>oklch(43.3% 0.139 300.3) | #4a2b73<br>oklch(36.7% 0.120 300.4) | #2c124b<br>oklch(25.7% 0.100 300.3) |
| `teal` | #eefdfc<br>oklch(98.3% 0.016 192.1) | #d1f9f6<br>oklch(95.3% 0.041 190.9) | #a2f1eb<br>oklch(90.5% 0.078 189.8) | #5ddcd4<br>oklch(82.2% 0.113 189.5) | #009c97<br>oklch(62.5% 0.108 190.8) | #007d78<br>oklch(53.2% 0.092 189.9) | #006965<br>oklch(47.0% 0.081 190.2) | #005653<br>oklch(40.9% 0.070 190.7) | #004441<br>oklch(34.9% 0.060 189.8) | #002524<br>oklch(23.9% 0.041 192.1) |
| `magenta` | #fff9fc<br>oklch(98.8% 0.007 345.3) | #ffedf7<br>oklch(96.3% 0.023 342.9) | #ffd7ec<br>oklch(91.9% 0.052 345.2) | #ffb2dd<br>oklch(84.9% 0.104 345.0) | #dc5dab<br>oklch(66.2% 0.180 345.3) | #bb3e8e<br>oklch(56.6% 0.181 345.1) | #a1317a<br>oklch(50.4% 0.166 344.7) | #862564<br>oklch(43.8% 0.148 345.0) | #6a1b4e<br>oklch(37.0% 0.125 345.3) | #43042f<br>oklch(26.0% 0.103 345.0) |

| Grade | Tint | Solid | Ink |
|---|---|---|---|
| A1 | #dbf8f3 | #299b90 | #006b62 |
| A2 | #ddf8ec | #389c7b | #006c50 |
| A3 | #e2f7e5 | #529b64 | #296b3b |
| B1 | #ebf5dd | #7a9542 | #4f6618 |
| B2 | #f8f2d7 | #9f8b23 | #6d5d00 |
| C1 | #fff0da | #b88120 | #7f5600 |
| C2 | #ffefe4 | #cc7630 | #934b00 |
| D1 | #ffeee9 | #d96c4b | #9f4022 |
| D2 | #ffeeec | #e06465 | #a5393c |
| D3 | #ffedf1 | #dc638a | #a1385d |

Canvas: #f8f6f5 (oklch(97.4% 0.003 48.7)). Categorical: #4690d7, #c37c00, #009c97, #dc5dab, #0095c9, #00a05b, #a274e8, #fe4741.

### Typography

* `font-sans` — Inter Variable: everything on screen except what follows.
* `font-display` — Inter too, set tighter: **page titles and key figures only**
  (KPI numbers, the grade), never section titles, table heads or labels.
* `font-document` / `font-report` — Inter: the risk report on screen and paper.
* No capitals set by style anywhere (no `uppercase`, no wide tracking):
  labels, eyebrows and table heads are sentence case.

**The scale** (rem; the interface text size multiplies it): `text-caption`
12 · `text-small` 13 · `text-body` 14 · `text-lead` 16 · `text-title` 20 ·
`text-headline` 26 · `text-display` 32 px; a screen multiplies
them (see **Zoom and text size**: running text is 15.4 px at 100 %, 17 px at 110 %). **Three weights**: regular,
`font-medium`, `font-semibold` (bold only with the display face, which has no
semibold). Section titles are `text-lead font-semibold`, sentence case,
neutral 900. Money and counts: `tabular-nums` (the `num` utility). Inter and PT
Sans Narrow carry Cyrillic and the Uzbek Latin modifier letters (ʻ U+02BB and
‘ U+2018), checked on the token page. `src/design/scale.test.ts` refuses an
arbitrary text size, a Tailwind size name, an off-scale weight, spacing off
the 4 px grid and a hex colour in a class.

### Spacing, radius, elevation

A **4 px grid** (Tailwind's 0.25 rem unit); `*-0.5` (2 px) only for hairline
offsets — no 6 / 10 / 14 px steps. Larger gaps between groups, smaller inside
them, instead of borders. Radii `rounded-sm` 4 · `rounded-md` 6 ·
`rounded-lg` 8 · `rounded-xl` 12 px. Two shadows: `shadow-card` (a hairline
lift at rest) and `shadow-pop` (overlays); borders are neutral 200, rows
divided by neutral 100.

### Layers and overlays (bug 2026-11-03)

**One z-index scale**, lowest first (`--z-*` in `index.css`, mirrored by
`src/components/ui/layers.ts`, checked by `layers.test.ts`):

| layer | value | what sits there |
|---|---|---|
| `base` | 0 | the page; inside ONE component `z-[1]`…`z-[3]` order its own parts (a frozen column under a sticky table head) and reach nothing outside it |
| `raised` | 10 | a page's own sticky parts: table heads, tab rows, toolbars, the bulk bar, a form's sticky footer |
| `sticky` | 20 | the top bar, the company card's sticky name bar, the docked sidebar |
| `dropdown` | 30 | menus, listboxes, popovers, the calendar, tooltips, the search results |
| `drawer` | 40 | the sidebar drawer and the peeking sidebar (the one sidebar toggle sits a step above it) |
| `modal` | 50 | dialogs and confirmations |
| `toast` | 60 | the «new version» notice |
| `tour` | 70 | the guided tour |

Never a bare number (`z-50`, `z-[60]`, `z-index: 20`): the test refuses it. A
popover opened inside a dialog or a drawer goes one step above THAT layer
(`useLayerZ`, `LayerScope`), so a company picker or a calendar in a form is
never drawn under the dialog that opened it.

**Every overlay is portalled to `<body>`** (`Portal`, `Overlay.tsx`) on its
layer — wherever it is opened from. The cause of the bug: an ancestor with
`backdrop-filter` (the top bar), `filter` or `transform` becomes the
containing block of every `position: fixed` descendant, and `overflow:
hidden` clips it; «Запросить организацию» opened from the search was sized
to the 64 px top bar and cut off. `layers.test.ts` refuses a `fixed` element
in a file without `<Portal>` and any `createPortal` outside Overlay.tsx; the
shell's own fixed layers (the sidebar toggle, the hot strip, the peeking
panel — Tab must go from the toggle straight into the panel) are listed
there with their reason. A click inside a portalled overlay still bubbles
through React to whatever opened it: `LinkRow` ignores a click whose target
is not inside the row.

**Popovers** are placed by `useAnchoredPlacement` (pure rule
`placeAnchored`): under the anchor, above it when the room below is short
(< 200 px) and the room above larger, moved in from the left / right edge,
their height capped by the room on their side (they scroll inside); they
follow the anchor while the page scrolls. `useDismiss` closes one on a press
outside the anchor AND outside its portalled body, and on Esc before a
dialog under it sees the key.

**Dialogs** (`Modal`, and everything built on it): centred in the viewport
below the demo banner (`--demo-banner-bottom`, the banner's live bottom
edge — under the portal's header, nothing once scrolled away), at most the
viewport less 1 rem margins, head and buttons fixed and the body scrolling
between them — never off-screen at 1280×720, whatever the zoom. The
backdrop spans the whole window (`w-screen`, not `inset-0`, which stops at
the reserved scrollbar gutter). The page under an open dialog does not scroll
(`data-modal-open` on `<html>`): it would carry the demo banner away and
resize the dialog. Focus moves into the dialog when it opens
(to the dialog itself, or to a field it focuses), Tab and Shift+Tab go
round inside it, Esc closes the top dialog only, and focus returns to what
opened it. Guarded by `e2e/layout/overlays.spec.ts`: every overlay, banner
on and off, 1280×720 and 1920×1080, en / ru / uz — portalled, wholly inside
the viewport, on top, and (dialogs) a full backdrop, below the banner,
focus inside, Tab kept, Esc closing.

**Forms 2.0** (owner, 2026-12-24). One `Modal` for every form: an icon tile
and the title, one line of `description` on what the form does, the body,
and a footer that holds the buttons with `status` on their left («Чтобы
отправить: …»). `size`: `sm` a confirmation, `md` a short form, `lg` a form
in two columns, `form` (below), `xl` wide content, `studio` a full workspace (the rating
studio). Below `sm` a dialog is a sheet at the bottom of the screen.
`tone="danger"` marks what withdraws, rejects or ends. Something typed is
never lost to a stray press: the backdrop does nothing, and Esc or × asks.

**Forms are wide and low** (owner, 2026-12-25). A form that asks for data is
`size="form"`: 64 rem across, its body the `form-flow` grid, which puts as many
fields on a row as fit (three on a laptop, one on a phone). A field takes one
column by itself; a textarea and anything else takes the row; `form-wide` on a
Field asks for the row (an address, a source); a group that belongs together is
a `form-row`; a figure with its shortcuts is `FieldGroup column`. Fields go in
the order a person thinks: what it is about, then the figures on one row, then
the reason.

* **Press before type.** A choice of up to seven is on the screen, not in a
  list: `ChoiceCards` (a decision, with one line on its consequence),
  `Chips` (a reason, an amount, a term), `GradeRail` (the rating scale; the
  dot is the suggestion, never a selection). A figure that can be suggested
  is offered as a chip and stays open to typing.
* **`FieldGroup`, not `Field`, round buttons.** `Field` is a `<label>`: a
  press on its caption would press the first button inside.
* **The evidence sits where the judgement is made**, and the outcome (the
  grade, the authority meter) is live beside it.
* **The button says what it does, with the figure**: «Одобрить 80,000 USD».
  A long form keeps its buttons in a bar at the bottom.
* **A studio shows everything at once** (owner, 2026-12-28): it takes the width
  of the window and its blocks stand two by two, so nothing scrolls from
  1440×900 up — text and controls are never made smaller for that. What opens
  after a press has its place reserved. A reason out of a dozen is then a list
  in groups, not chips.
* **Text never leaves its box.** Flexible tracks are `minmax(0,1fr)`
  (`layoutContract.test.ts`), long values wrap (`wrap-anywhere`), and
  `e2e/shell/forms.spec.ts` measures it at 1440 and 390 px.

**A decision stands beside the page** (owner, 2026-12-31; `Modal beside`,
`components/ui/dock.ts`). Whoever decides must see what they decide on: on a
window of 72 rem and more the form is docked at the right edge and the page
moves over — `<body>` gives up `--dock-w`, and as it is the breakpoints'
container the layout answers by itself — still alive: tabs, tables, links. The
edge is dragged (kept per browser), one button opens the form over the whole
window and back without losing a letter, the menu steps aside below 112 rem.
Not modal: no backdrop, no focus trap; leaving the PAGE with unsaved work asks.
One form at a time: from inside a dialog, or while another is docked, it is the
ordinary dialog, as on a narrow window. Every form that takes a decision is
`beside`; data entry and confirmations are not.

* On the company card the form belongs to the page, not to the tab
  (`features/decisions/DecisionHost`): a tab asks `useDecisionHost().open(…)`.
* **It opens filled in** (`DraftBar`): the figures the rules propose and the
  reasons in words, marked as the system's draft, cleared by one press. A draft
  is pure code over facts already on screen (`rating/draft.ts`,
  `limits/draft.ts`, `terms/model.ts fillTerms`), proposes nothing where there
  is nothing to lean on, and is never recorded unless the person sends it.
* **A fact is shown once.** The card's band has the grade in full; the summary
  under it does not repeat it, the sticky bar does only when the band is gone.

**The case panel** (`ClaimDetailPage`, 2026-12-24). An object a person decides
on is one page: its stages across the top (`StatusTimeline`), the work in tabs
on the left, and on the right one sticky panel, the SAME on every tab, with the
figure the case comes to, how it is derived and the moves open now — never a
second set of actions in the header. The checks the decision rests on are a
list of sentences with a state each, and what they find is offered as text in
the refusal and in the request for information. On a phone the panel comes
first. The submission page (`RequestCasePanel`) follows it: the year's premium,
what is ready, the next step.

**Terms are read in money** (`policies/terms`, 2026-12-24). A policy draft, a
submission, a renewal and an endorsement edit the terms with ONE form:
`TermsFields` (sections, one line on what a term means, the common figures to
press, «Было» when it differs from the policy it follows) beside `TermsReading`
(premium of the year, the minimum's share, the liability, an example loss step
by step). An endorsement shows only the terms pressed to be changed. Never add
a second terms form or a second calculation: `terms/model.ts` runs the claim's
own `calculateIndemnity`.

### Motion

IBM Carbon's two modes. **Productive** (≈ 95 %: hover, press, menus, row
expand, tab switch): `--duration-fast-01` 70 ms, `fast-02` 110 ms (the default
of every `transition-*`), `moderate-01` 150 ms; **expressive** (rare: page
entry, a completed major step): `moderate-02` 240 ms, `slow-01` 400 ms. Easings
`--ease-productive-standard | -entrance | -exit` and
`--ease-expressive-standard | -entrance | -exit`; ease-out entering, ease-in
leaving, never linear. `prefers-reduced-motion: reduce` turns every animation
and transition off (`index.css`) — nothing essential is conveyed by motion.
Interaction feedback stays under 100 ms (optimistic writes); no animation
delays content.

## App shell

* **Sidebar, as in the Claude app (owner-specified details, Prompt 24):**
  pinned (w-64) or hidden — never an icon rail, and NEVER animated: pin,
  unpin and peek are instant (no slide, fade or width transition; the e2e
  test asserts `transition-duration: 0s` and no animation on the panel and
  its container).
  * **One toggle that never moves.** On a desktop the toggle is a single
    `SidebarToggle` in a fixed layer above everything (`AppShell`), 20px
    in and centred in the 64px top row, in every state — pinned, hidden,
    peeking. Only its colours follow what is behind it (light icon on the
    menu and the top bar alike); same icon, hit area and
    position. The panel's top row reads `[toggle] [TCI ERP]` and keeps a
    blank of the toggle's size where the fixed button sits; hidden, the top
    bar keeps the same blank.
  * **Peek.** Hidden, resting the pointer on the toggle or on the 8px strip
    along the left window edge for 100 ms (`PEEK_OPEN_MS`) shows the whole
    panel — logo, workspace switcher, items, badges — over the content,
    which does not move. It goes 300 ms (`PEEK_CLOSE_MS`) after the pointer
    has left both the panel and the toggle, on Esc, and on a click outside.
    A click on the toggle while peeking pins it in place.
  * **Keyboard and a11y.** The toggle carries `aria-expanded` and
    `aria-controls="app-sidebar"`, and comes before the panel in the
    document, so Tab goes from it into the menu; Enter on it pins; focus is
    never trapped. Ctrl/⌘ B pins and unpins. The tooltip («Показать меню» /
    «Скрыть меню» + the shortcut) opens below the button, never over the
    name.
  * Below 1024px it is a drawer (no animation either) with a backdrop that
    closes on navigation and on Escape, carrying its own toggle in the same
    spot. The pinned state is remembered per browser (`tci-erp-sidebar`).
    Logic: `layout/shell.ts`; acceptance: `e2e/shell/sidebar.spec.ts`.
* **Role workspaces:** the top of the sidebar is the workspace switcher
  (icon, «Рабочее пространство», the workspace name; a list when the person
  has several). Below it «Общее» (dashboard, agenda, companies), then the
  workspace's own tools under its name. Switching lands on the workspace's
  first tool (`workspaces.ts`).
* **Sections with views:** a desk's section is one sidebar item with tabs
  under the page header (`?view=`), never several items: «Полисы» (Обзор ·
  Реестр полисов · Договоры · Шаблоны договоров) and «Кредитные лимиты»
  (Обзор · Очередь решений · Действующие лимиты · Мониторинг · Рейтинги ·
  Группы · Мои полномочия). The section is a `SectionPage`: ONE header (the
  section's title and subtitle) and ONE tab strip, which stay exactly where
  they are whatever the view — same width, same height, measured headlessly
  in every view. A view never renders its own `PageHeader`: its one-line hint
  and its actions (a filter switch, its primary button) go in a `ViewBar`
  under the tabs. Views load lazily inside the section's own Suspense, so the
  header and tabs never blink while one loads. A tab may carry a count. A
  sub-choice inside a view (the request queues) is a `Segmented` control, so
  two rows of tabs never stack. The tab rule is an inset shadow, so the strip
  never overflows vertically (no stray scrollbar).
* **An object page** (a claim, a declaration, an overdue notification, a
  policy) is composed from `components/ui/detail.tsx`, never hand-built:
  `DetailHeader` (eyebrow naming the kind of object, the title, the status
  badge beside it, a meta line of links joined by dots, the actions);
  `KeyFigures` (the few numbers that matter, in ONE card divided by
  hairlines, every cell left-aligned the same way and as wide as its content
  needs — a figure never breaks onto a second line, whole cells wrap instead,
  so a trillion with its currency stays on one line; `text` for a word such as
  a cause of loss; `muted` for "not yet"); `DescriptionList` (label → value
  rows, tabular figures, `columns={2}` instead of stretching a label away
  from its value); `Callout` (what needs attention, amber when it can wait,
  red when it blocks, with the action as a link).
* **Actions have a hierarchy.** One primary button (the next step), then
  secondary ones, the edit, and destructive actions LAST as `dangerOutline`
  (red outline; the filled `danger` is for the confirm button of their
  modal). The sky `accent` button is one call to action per screen at most —
  never one per table row. An action inside a table row is a text button or
  an icon, so rows with an action are as tall as rows without.
* **Cards and tables.** A `Card` has no padding of its own: every Card states
  one, or is a flush `overflow-hidden` frame whose rows pad themselves. A
  `Table` draws its own frame and is never wrapped in a Card. Table heads do
  not wrap; identifiers, dates and amounts do not wrap; numeric heads are
  right-aligned over right-aligned numbers. `layoutContract.test.ts` checks
  the first two on the source.
* **One date format.** `formatDate` (05 Oct 2026 / 05 окт. 2026 /
  05-okt 2026) and `formatMoment` (the same + time) everywhere; `formatDue`
  shows a midnight-UTC deadline as a date (never "05:00"); `formatPeriod`
  names a month or quarter («сентябрь 2026»); `formatRate` reads a premium
  rate stored as a percentage (0.18 → 0.18%, never 18%). No ISO string is
  sliced for display (`layoutContract.test.ts`). A change that rounds to zero
  has no sign, arrow or colour.
* **Nothing moves between views or sections.** `html` reserves the
  scrollbar's gutter (`scrollbar-gutter: stable`): a short view (a 7-row
  register) and a long one (an overview) would otherwise differ by the
  scrollbar's width and every centred or right-aligned element would jump.
  Every page, sections included, uses the shell's full content width — no
  page narrows itself with its own `max-w-*` except a form (password,
  statement entry). Verify headlessly with scrollbars SHOWN: Playwright passes
  `--hide-scrollbars` by default, which is exactly what hides this shift
  (`ignoreDefaultArgs: ['--hide-scrollbars']`).
* **Top bar:** sidebar button (when hidden), the current section (icon +
  name), the ONE search field (Ctrl/⌘ K puts the cursor in it — see «One
  search» below), language switcher, account menu.
* **Pages load lazily**, one chunk per feature module (`lib/lazyPage.ts`),
  with a skeleton inside the shell while a chunk arrives. Only the Russian
  strings are bundled; en / uz are fetched on first use (`i18n/index.ts`,
  `useFixedT` for a report printed in another language).
* **Flags** are SVG (`CountryFlag`), loaded per country — Windows does not
  draw emoji flags.

### The policyholder's portal (2026-12-25)

The same frame as the staff app, with its own menu in the order a policyholder
lives with a policy: home; cover (policies, limits); each period (declarations,
premium); when a buyer does not pay (overdues, claims); papers (submissions,
offers, contracts); profile. A left menu from 64 rem, a menu sheet below. The home page
answers three questions top to bottom: how the cover stands (the band), what
waits for you (`portal/todo.ts`, the most urgent first, one press to each), and
what the insurer is working on.

## Dashboard

The first screen of a day (`pages/TodayHero.tsx`): a greeting, the NEXT TASK —
the one that is due first, with «Приступить» straight to the screen where it is
done — and the map of the trade the book insures (`components/map`): a point
per buyers' country, sized by the limits in force and coloured by the worst
grade there, an arc from the policyholder's country, labels for the largest
that have room (`flows.ts`, tested), each leading to that country's limits. The
dots are generated from Natural Earth (public domain); nothing is fetched.
The band stays LOW (owner, 2026-12-25): about a third of a laptop's height, so
the desk's work starts on the first screen — a map 3.4 times as wide as high,
the task's button beside its text, tiles without pictograms.

**Work goes one item after another.** A decision and a claim carry a
`WorkStepper` above the band: the place in the queue, back and next, in the
order the dashboard shows (`limits/workbench/queueOrder.ts`,
`claims/queueOrder.ts`). After a decision «next» is what moved into its place.

Every role has its own (`pages/RoleKpis.tsx`, `pages/RoleBoard.tsx`; the acting
role decides). The band carries the figures the desk answers for; under it, pairs
of panels of one height: the desk's queue first, then its Agenda, then what it
watches. A panel is a `ListPanel` (five rows, each leading to its object, one
badge at the right) or a `BarsPanel` (counts that share ONE axis: stages of a
pipeline, users per role; never policies next to limits). Row order is pure and
tested (`pages/roleBoards.ts`); a panel still loading or failed says so and never
reads «nothing to do». A figure of another department's work has no place here.

## Core components (`src/components/ui`)

Button (primary cobalt / secondary / ghost / danger, sizes
md·sm), Input, Textarea, Select, Field (sentence-case label above + hint or
error), FormSection, Segmented,
Card, Table (light head; dense financial variant: tighter rows), Tabs (with
counts), Badge, Modal, EmptyState (with icon), PageHeader (eyebrow + display
title), SectionTitle, StatCard (key figure with a coloured top rule and
tone), Skeleton, Spinner, BrandMark, GradeScale (engine grade bands),
RatingGauge (semicircle 0–100 with needle and change vs previous) and
RatingLegend (the ten-band scale), Combobox (typeahead), AmountInput,
LinkButton, ConfirmDialog, PasswordInput. Screens compose these — no ad-hoc
one-off controls.

**Every password field is a `PasswordInput`** — the `Input` with an eye
button laid over its right edge («Показать пароль» / «Скрыть пароль»,
`aria-pressed`, `aria-controls`, a `title`). The button is absolutely
positioned at a fixed size and the input reserves `pr-10`, so toggling moves
nothing; a form that stays on screen after a successful submit changes
`revealResetKey` to hide the password again. `passwordReveal.test.ts` refuses
a bare `type="password"` anywhere else.

### Components v2 (Prompt 30, phase 2)

* **Table v2.** Row density is the person's (`tablePrefs.ts`, per browser):
  compact 40 / regular 48 / relaxed 56 px rows at 100 % — staff screens
  regular, the portal relaxed; the financial `dense` table keeps its own.
  `stickyHead` keeps the head in view (the table scrolls inside a box as tall
  as the viewport allows), `freezeFirst` keeps the name column in view while
  a wide table scrolls sideways. A registry gives its Table an `id` and puts
  a `TableSettings` («Вид таблицы») beside its filters: density and which
  columns show (the first never hides; remembered per person). Row actions
  are revealed on hover by OPACITY (`RowActions reveal`). A search marks what
  matched (`Highlight`). Loading is `SkeletonRows` at the density's height —
  never a spinner in an empty table. A row's quick view is a
  `QuickView` (no side panels: owner, 2026-12-25): a wide, low card in the
  middle, the facts in columns with the label above the value, «2 из 6» with
  arrows (and ← →) to the row before and after, and the way to the full page
  in its footer.
  `BulkBar` appears at the foot once rows are selected. The pieces are
  primitives — `QuickViewButton` (the hover «eye», in `RowActions reveal`
  sized `actionsCol([], 1)`), `SelectCheckbox` (head and row) and
  `useRowSelection` — never hand-made again. A row click still opens the
  full page; a link inside the row stops the click so it does not open
  twice. In use on: companies, the credit limits queue and «Действующие
  лимиты», policies, submissions, claims, declarations, overdue
  notifications and the data requests queue; quick view on companies, the
  limits queue, policies, claims and declarations; the bulk bar (CSV) on
  companies, policies and claims. Regular rows pad a cell by 1 rem a side,
  so a narrow column taken over from a `dense` table needs its longest
  header word re-measured (the layout guard says which).
* **KpiCard.** The figure is the hero (display face), its unit small beside
  it, the label above; under it a change against a STATED baseline — arrow
  and words, coloured by meaning (`good="up"|"down"|"none"`, `kpi.ts`), never
  by direction alone — and a sparkline. No baseline, no change: a register's
  running count (`runningCountByMonth`) is a real baseline, a guessed one is
  not.
* **Badges.** One rule for every tone: the ramp's 100 tint, 700 ink, 200
  hairline. A grade is a `GradeBadge` in the grade scale's own tint and ink
  (A1 teal … D3 crimson), the same everywhere; `lib/grade.ts gradeTone` is retired.
  Each person picks the text on coloured badges (0089, «Текст на цветных
  метках»): WHITE (the default) reverses the pair — the 700 shade (a grade's
  ink) is the fill behind white text — DARK keeps the tint with the 700 ink.
  The classes carry both (`in-data-[badge-ink=white]:…`, literal so Tailwind
  generates them); `data-badge-ink` is set on <html> in light mode only and
  never on paper, and the contrast guard pairs the white text with the fill
  under the same variant. The grey neutral tone is not a colour and keeps its
  tint.
* **Human-scale amounts.** `HumanAmount` («3.18 млрд UZS») in summaries, key
  figures and sentences, with the full value on hover and for screen
  readers. Tables keep full values: never both styles in one column.
* **Empty states.** `EmptyState pictogram=…` draws one of our own line
  pictograms (`pictograms.tsx`: companies, documents, limits, claims,
  allDone, search, chart, inbox, error — 2 px strokes, one sky accent); a
  search that found nothing uses `search`.
* **Inline success.** `useFlash()` + `Button done`: the button becomes a check
  for about a second in the same box — no toast over the content.
* **One search (owner, 2026-10-26; replaced the ⌘K palette).** One field in
  the top bar, no popup on click. On a list page it FILTERS the page
  (`usePageSearch('<nav key>')` reads `?q=`, `lib/pageSearch.ts` filters):
  terms separated by commas narrow the list in order; a term equal to a value
  of a row (a whole name, a policy number, a country code) matches exactly,
  any other as «contains»; case, accents and the Uzbek apostrophes never
  matter; `Highlight` marks every term. A page offers NO search box and NO
  filter picker of its own — a country, a status, a currency, a band is one
  more term; view switches (tabs, «All / Buyers», «Open / All») stay. While
  typing, a list under the field shows what the last term finds elsewhere
  (companies, policies, claims, submissions, sections — only those the
  ACTING role may open, `paletteSources`), folded to one line on a page that
  is being filtered; Enter opens the one exact match. No country is ever
  required to find a company.
* **Forms.** Labels above in sentence case; long forms in `FormSection`s;
  checked when a field is LEFT (`useTouched`, `checkRequired` / `checkEmail`
  / `checkUrl` → `ui.validation.*`), all at once on submit, never while
  typing; the primary button names the outcome («Создать организацию», not
  «Сохранить»); a dialog keeps its head and buttons while its body scrolls.

### Signature screens — «bold fintech» (Prompt 30, phase 3, owner-chosen)

Every screen of an object, a queue or a section opens with a `HeroBand`: an ink
band with cobalt light and a magenta corner (`hero-light` in `index.css`, a
gradient, no picture), the title in white, an eyebrow in sky 200, the figures
as glass tiles (`KpiCard tone="inverse"`) or in one line (`line`; `line="detail"`
keeps the small text under them, for a decision). `DetailHeader` IS this band,
compact, so every object page has one. A tile's colour `ribbon` is a status or a
grade, never decoration. Light text on the band uses only white, accent 100 and
sky 200. The band is the one loud element of a screen; the rest stays calm. The
sign-in panel and the brochure share its light; the sign-in's picture is the world with the insured trade crossing it (`map/WorldTrade.tsx`, an illustration, loaded apart from the form).

### Nothing is cut (owner, 2026-12-24)

* A control's height follows the text (`controlHeight.ts`) and it has no
  vertical padding: padding inside a fixed height had cut the names in selects
  in half (`controls.test.ts`).
* A table narrower than it needs lets SECONDARY columns go, in the order the
  screen declares (`yields`), before a name shrinks below 13 rem; a line under
  it names them and shows them all (`columnFit.ts`).
* A list row's actions lie over the end of its text and appear on hover; at
  rest the title has the whole width.
* `e2e/layout/clipping.spec.ts` opens every recorded screen in Russian at
  1366 px: no field, button or column head smaller than its text, no page that
  scrolls sideways.

### Structure (Prompt 30, phase 4)

* **A decision page is one decision column.** The work comes first — the
  decision form, the validation step, or what is missing — and what it rests
  on (the request, the buyer, what changed, the rule's answer) sits beside
  it as context. Where a decision meets a limit, the limit is a `Meter`
  (label, the figure «X of Y», a note in words; the colour repeats the note:
  ok / near ≥ 90 % / over) and the amounts compare as bars on one scale
  (`DecisionBar`: requested, recommended, in force, this decision).
* **Many tabs are grouped.** A card with more than six tabs shows SECTIONS on
  top and the active section's tabs as a switch under it; the URL keeps
  naming the tab, so deep links never break (`entities/cardTabs.ts`).
* **A long sheet keeps its headings.** The sheet-tab row and the table's
  column headings stick under the top bar (`StickyTableFrame`); a sheet
  switch sits IN the tab row, never between the row and the table, so every
  sheet starts at one height. The sheets are `border-separate` with no
  spacing: a collapsed table's borders do not travel with a sticky head.
  Switching sheets while the row is stuck shows the new sheet from its top,
  in the same place, and the sheet area is never shorter than the screen,
  so a short sheet does not pull the page back.
* **An object card keeps its name.** On the company card the section tabs
  stick, and once the hero has scrolled away a slim ink bar above them
  names the company — flag, name, grade (`CardStickyBar`); it lies over the
  hero's foot, so nothing moves when it appears. Its height is
  `--card-sticky-h`, under which the financial rows stick.
* **A section's book is on its band.** «Кредитные лимиты» (credit desk) and
  «Полисы» (commercial desk) carry their book's key figures on the
  band, in ONE line beside the title (`HeroBand line`; tiles until the audit
  of 2026-12, when they pushed the list off the first screen) — exposure, active limits, buyers, policies; active policies,
  open claims, credit limits, overdue premium — on EVERY view of the section
  (`SectionPage figures`, `portfolio/BookFigures.tsx`), so the tabs under
  the band never move. Roles without the overview keep the compact band.
* **The client follows, never guesses.** The portal home lists what is open
  with a simple `StatusTimeline` (steps in the policyholder's words, passed
  steps checked, the current one named; amber when it waits on THEM).
* **Targets are big enough** (WCAG 2.2, 2.5.8): everything clickable is at
  least 24 × 24 px or has no other target within 12 px of its centre —
  `e2e/layout/targets.spec.ts` checks every guarded screen.
* **An empty choice says why.** A picker with nothing to choose is disabled
  and the form says why and where to go (the overdue form with no buyer
  holding a limit).

### Interaction rules (owner review, October 2026)

Each was found on a real screen; `layoutContract.test.ts` enforces the
mechanical ones.

* **One action, one place.** An action is offered once per view — never in a
  section header AND in the empty state below it. A section with rows shows
  it in its header; while empty, the empty state carries it. A page-level
  action stays in the page header and the empty state only explains. A list
  emptied by filters says so and offers «Сбросить фильтры», not «create».
* **Pick from long lists by typing.** A company is chosen with `EntityPicker`
  (suggestions appear as you type — name or registration number, matching
  letters in bold, flag and country under each — and «Запросить
  организацию» when it is not there); a country with `CountryPicker` (any
  language or the ISO code). Never a listbox `<select size>`, never a native
  dropdown of the whole registry or of 249 countries. A filter lists only
  the values the data actually holds, with counts.
* **No box in a box.** Inside a Card or Panel an EmptyState and a Table drop
  their own frame (`FramedContext`).
* **A section header is one `SectionTitle`** with `hint` and `actions` — one
  height whether or not a button sits beside it, the button never hanging
  over the content, the same spacing everywhere. Never a hand-made
  `justify-between` row around it.
* **Confirmations are `ConfirmDialog`** (styled, translated, the button names
  the action) — never `window.confirm`. A button that navigates is a
  `LinkButton` — never `<a>` around `<button>`. Add-buttons carry a `Plus`
  icon, never a typed «+».
* **Escape closes the top dialog only**; in a picker it closes the list,
  not the dialog.
* **Dates are typed day first in `DateInput`** — a mask (ДД.ММ.ГГГГ /
  KK.OO.YYYY / DD/MM/YYYY) or a calendar in the interface language, Monday
  first, today from the Tashkent calendar — never the browser's
  `<input type="date">`, which showed «mm/dd/yyyy» in a Russian interface.
  The value is ISO. A contract test refuses `type="date"` anywhere else.
* **Lists fit a laptop.** At 1280px with the sidebar docked (≈960px of
  content) a list does not scroll sideways: names sit on one line in
  `Truncate` (full text on hover), the main text column is `cell-fill`
  (takes the width left and cuts there), numeric cells are `num` and never
  wrap.
* **Dialogs space their fields evenly** — the Modal body is a `gap-4` column;
  never `-mt-*` hacks; hints go in `Field`'s `hint`.
* **Every literal translation key exists** (`i18n/keysExist.test.ts`) — a
  missing one is printed raw on screen.
* **A row opens its object; a link opens its own** (owner, 2026-10-27). In a
  list whose rows are objects with a page (a limit, a policy, a claim), the
  row is a `LinkRow`: a click anywhere on it opens the row's object, Enter
  on the focused row too, Ctrl / ⌘ / middle click a new tab, and a click
  that ends a text selection selects. Every link in the row names ITS
  object — the buyer opens the company, the policy number the policy, the
  policyholder their company — never the row's. Links, buttons, checkboxes
  and menus keep their own click (`linkRow.ts`, `[data-row-ignore]` for
  anything else); no `stopPropagation` is needed. A row with no page of its
  own (an instalment, an invoice line, a grant) stays plain, and a row that
  opens a detail in place keeps doing so. `e2e/shell/linkRow.spec.ts`.

### Badges (owner rule, October 2026)

Grade, role, status, the Agenda's type tags, counters and chips are ONE
object (`src/components/ui/badgeStyles.ts`); only the colour tone varies.

| size | where | height | padding | text | weight |
|---|---|---|---|---|---|
| `sm` | tables, rows, running text, tab and sidebar counts, chips | 20 px (`h-5`) | `px-2` | 12 px (`text-xs`, leading 16 px) | medium |
| `md` | beside a page title (`PageHeader` / `DetailHeader` `status`) | 24 px (`h-6`) | `px-2.5` | 13 px (leading 20 px) | semibold |

* **One font: the body face (Inter)**, set on the badge itself
  (`font-sans`), so a badge never inherits the condensed display face of a
  heading it sits near.
* **One case: as translated, never capitals** (`normal-case`, set on the
  badge, so an uppercase heading cannot impose it). The labels are
  translated words in three languages; capitals make Cyrillic and Uzbek
  Latin with its ‘ wider and harder to read, the column reservations
  (`LABEL_SETS`) are measured in mixed case, and codes that are capitals
  (A1, ADT, NQL) stay capitals because they are written so.
* **One radius: the pill** (`rounded-full`), with an inset 1 px ring in the
  tone.
* **Counters** (`Count`: tab, sidebar and section counts) are the `sm`
  badge in counter form — its height, font, text size and weight, with the
  narrower counter padding (`px-1.5`) and a minimum width of two numerals,
  so 9 → 10 moves nothing.
* **Header badges sit beside the title, never inside the heading**: the
  `status` slot of `PageHeader` / `DetailHeader` centres them on the title
  (`items-center`) and makes them `md` through `BadgeSizeContext`.
* **Not a badge**: an avatar, the ISO code in place of a missing flag, and
  the Agenda's filter chips — toggle buttons, sized as a small Button.
* Anything that must be a button or a list item and look like a badge wears
  `badgeClassName(size, tone)` with `data-badge={size}`. `badges.test.ts`
  refuses `size="lg"` and hand-made pills; `e2e/layout/badges.spec.ts`
  checks on every guarded screen, in en / ru / uz, that badges of one size
  share one height (the spec's), that neighbours share a centre (±1 px), and
  that header badges are centred on the title.

### Side-by-side cards (owner rule, October 2026)

Cards placed next to each other end on one line. **A row of cards is a
`PanelGrid`** — never a hand-made `grid items-start lg:grid-cols-…`
(`layoutContract.test.ts` refuses one outside a short list of rows that are
not card rows, each with its reason).

* **Equal height.** The grid stretches its children: every card in a line is
  as tall as the tallest, its content stays top-aligned and the spare space
  stays at the bottom of the shorter card. Any child spans the row
  (`*:row-span-2`), so a plain `Card` (or a component whose root is one)
  stretches as a `Panel` does.
* **Bodies start on one line.** A `Panel` is a two-row subgrid (head, body):
  a two-line hint beside a bare title does not push one body down.
* **Footers on one baseline.** A Panel's `footer` (an action bar) is pinned
  to the bottom of its body, so the action bars of a row sit on one line at
  the bottom of the cards. A growable element in a body (a list, a preview, a
  textarea) may take the spare height with `h-full` instead.
* **Guarded.** `PanelGrid` marks itself `data-card-row`;
  `e2e/layout/cardRows.spec.ts` checks, on every screen the layout guard
  visits, at 1280 and 1920 and in en / ru / uz, that the cards sharing a top
  edge share their bottom edge (±1 px).

**Two panes** (Agenda → Triage) are the full-height variant: both panes
take the viewport's height below the header (`useFillViewport`), so their
bottoms always align; each scrolls inside itself under a pinned header, the
page never does, and the selected queue item is kept in view (J/K too).

Not card rows, and left as they are: a column of stacked sections beside a
card (the limit request), a document beside its side column (contract
draft, portal contract), the portal's policy list beside its next-steps
aside, and sections inside one card.

### No layout shift on interaction (owner rule, October 2026 — zero tolerance)

Hovering, clicking, opening a menu, a button starting to load, a status
changing, a count refreshing or the language switching **never moves or
resizes anything else** — not by one pixel. Checked in the browser by the
layout guard (`e2e/layout/`, every table/list screen × en/ru/uz × 1440 and
1280 px, fails on a move over 1 px) and on the source by
`layoutContract.test.ts` and `columns.test.ts`. One exception, asked for by the
owner (2026-12-31): a decision opening beside the page moves the page over; its
closing puts everything back exactly, which the guard checks.

**Tables are fixed-layout with declared widths.** Copy this:

```tsx
import { Badge, Button, COL, RowActions, Table, actionsCol, labelCol } from '../../components/ui'

// One width per column, in order. COL.fill is the main text column (one,
// or two sharing equally): it takes what is left and cuts with an ellipsis.
const COLUMNS = [COL.code, COL.fill, labelCol('policyStatus'), COL.money, actionsCol(['edit'])]

<Table columns={COLUMNS}>
  <thead>
    <tr>
      <th>{t('policies.fields.number')}</th>
      <th>{t('policies.fields.policyholder')}</th>
      <th>{t('policies.fields.status')}</th>
      <th className="num">{t('policies.fields.maxLiability')}</th>
      <th><span className="sr-only">{t('common.actions')}</span></th>
    </tr>
  </thead>
  <tbody>
    {rows.map((r) => (
      <tr key={r.id}>
        <td className="font-mono">{r.policy_number}</td>
        <td>{r.name}</td>
        <td><Badge tone={tone(r.status)}>{t(`policies.statuses.${r.status}`)}</Badge></td>
        <td className="num">{formatAmount(r.amount, locale)} {r.currency}</td>
        <RowActions>
          <Button size="sm" variant="secondary">{t('common.edit')}</Button>
        </RowActions>
      </tr>
    ))}
  </tbody>
</Table>
```

* `<Table columns={…}>` lays the table out with `table-layout: fixed` and a
  `<colgroup>`: a column is exactly as wide as declared whatever its cells
  hold. Widths come from `src/components/ui/columns.ts`: `COL.date`,
  `COL.moment`, `COL.period`, `COL.amount`, `COL.money` (amount + currency),
  `COL.moneyShort`, `COL.code`, `COL.count`, `COL.days`, `COL.pct`,
  `COL.grade`, `COL.currency`, `COL.person`, `COL.pair`, `COL.review`,
  `COL.share`, `COL.icon`, `COL.fill` — or any CSS width. Several badges side
  by side: `labelsCol(['entityRole', 'entityRole'])`. Below the sum of the widths (plus 6rem for
  each fill column, `fillMin` to change it) the table scrolls sideways instead
  of crushing a column.
* **Cells keep to one line** and cut with an ellipsis; a cut cell names its
  full text on hover (`title`, set by the table itself). A cell that must wrap
  says so (`whitespace-normal`) — its row is then taller, but always the same
  height. **Headers are never cut**: they wrap between words (balanced, on the
  bottom line), so a column is sized for its content, not for a long
  uppercase caption; a single word longer than its column fails the guard.
* **Numbers**: `num` on the `<th>` and the `<td>` — right-aligned,
  `tabular-nums`, never wraps. Not on a text line (a key figure's label, a
  sentence with a number in it).
* **Status columns reserve their widest label in en, ru and uz:**
  `labelCol('claimStatus')`. Each vocabulary is a `LABEL_SETS` entry (its i18n
  keys and the length of its longest label); `columns.test.ts` reads the three
  locale files and prints the number to write when a translation outgrows it.
  A new status vocabulary in a column is a new `LABEL_SETS` entry first.
* **Action columns** are `<RowActions>` (the `<td>` itself — it never clips, so
  a focus ring or a menu is not cut) sized with `actionsCol([...labels], icons)`
  for the labelled buttons it can hold, each at its widest translation. A
  button that is not offered in this row is still absent from a column that
  is wide enough for it — the column never depends on the row.
* **When the buttons do not fit, the secondary ones fold into ⋯**
  (`ActionsMenu trigger="icon"`, destructive items last and in red): one
  primary button per row plus the menu. The menu is `fixed`, so it never
  grows a scrollbar on the table's card.
* **Revealed on hover by opacity, never `display`.** `<RowActions reveal>`
  fades its buttons in while the row is hovered or focused; their space is
  always taken. `hidden group-hover:flex` is the bug this rule exists for
  (the Agenda row used it: the title jumped left on every hover).
* **Loading stays inside the button's box**: the label keeps its place (a
  spinner replaces the icon or overlays the label), the button keeps its
  min-width. A row never grows a line while it saves; an error goes in a
  Callout above the table, not under the row.
* **Never a conditional column**: a cell with nothing to say renders «—» or
  stays empty — it is never left out of one row.

**Badges, chips, tab counts and sidebar badges reserve their width.**

* A number in a pill is `<Count value={n} />`: tabular digits in a box at
  least two digits wide, so 9 → 10 does not push its neighbour.
* A tab that counts passes `count: n || null` — `null` keeps the pill's place
  (invisible) while it loads or is zero; `undefined` is a tab that never counts.
* A toggle chip has its border in BOTH states (navy when pressed), and the
  same font weight: pressing it never changes its width.
* A Badge never grows past its cell: a label longer than its reserved column
  is cut with an ellipsis (and the guard fails on it — reserve more).
* Key figures and cards (`KeyFigures`, `StatCard`): values in tabular digits,
  so a refreshed figure keeps its width; the figures of one strip share one
  height (the flex row stretches them), so a meta line under one of them does not
  make it taller than its neighbours.

**The guard** (`e2e/layout/layout.spec.ts`, part of `npm run test:e2e` and
CI). Screens come from the router: `e2e/layout/screens.ts` names every route
in `App.tsx` with the demo user who opens it, or the reason it has nothing to
guard — a new route fails the guard until it is listed. Their data is the
demo book, recorded once from canonical by the manual tool
`tools/layout-fixtures/record.mjs` (reads only; sanitised) into
`e2e/layout/fixtures/<role>.json`, and replayed by the stub with the network
**sealed** (`e2e/support/network.ts`): every `*.supabase.co` call is answered
by the stub, anything else that would leave localhost is aborted — never
continued or fetched — and the test fails if a request tried. The guard
never reaches canonical. For each screen, each tab found on it, en/ru/uz, 1440×900
and 1280×800: the boxes of every table (header, first row), the first row of
every `data-layout-row` list, every tab and toolbar chip are recorded; then
each first row is hovered and each control in it hovered, clicked and
dismissed with Escape (a disclosure is closed by a second click, and only what
lies below its row may move); any box moving or resizing by more than 1 px
fails, and so does a cut header word, badge, number, date or button, a table
that scrolls sideways or a tab strip that does (`LAYOUT_STATIC=1` runs only
these static checks, for calibrating widths). A list that is not
a table marks its rows `data-layout-row` to be guarded. Re-record after a
screen gains a query:

```sh
SUPABASE_ANON_KEY=… DEMO_PASSWORD=… \
  node --experimental-strip-types tools/layout-fixtures/record.mjs [role …]
```

### The rating scale

Ten grades, A1 (1, exceptional) to D3 (10, bankrupt), as at Allianz Trade. The
number with its tenth stands after the grade everywhere: «B2 · 4.6»
(`lib/gradeScore.ts`); the 0–100 score behind a calculated grade is shown on the
rating tab and in the report only. `src/lib/ratingScale.ts` draws the one scale
— gauge, legend, report, factor bars: each grade as wide as its interval of
scores, D3 without one, since only a person records it. Bounds mirror the engine
(tested). Sectors keep A–D, countries 0–7, agencies their own letters.

## The Agenda (`src/features/agenda`)

A queue to work, not a report. The page title keeps the house heading; under
it ONE live summary line (overdue in red, money at stake in UZS, today's
desk, cleared today). Right: List | Triage (`Segmented tone="solid"` — as tall as the select and button beside it, the
chosen segment filled to the edge, no rim round the colour,
remembered per person) and «Группировать: …» — in BOTH views (the triage
queue is grouped the same way), as wide as its widest choice, so neither
switching views nor picking a grouping moves the switch.

* **Chips**, not dropdowns: All, Assigned to me, then one per task family
  present, with live counts; the dashed «Отложенные» chip at the far right.
  State lives in the URL (`?family=&mine=1&snoozed=1`). Any screen changes
  one parameter through `useUrlParams` (`src/lib/urlParams.ts`), which starts from
  the address bar: the router's `prev` is the last render's, and of two quick
  presses the second would undo the first (`urlParams.test.ts` refuses it).
* **Groups**: one white card each, rows separated by hairlines; the header
  is a dot in the group's colour (red Overdue, amber Today, grey otherwise —
  every group has one), the name (red for Overdue), item and task counts, and the UZS sum (amounts without a rate are left out and said so).
  «Позже» starts collapsed.
* **Row** (~56px), on ONE grid shared by every row, sub-row and composer
  (`rowGrid.ts`: stripe · chevron slot · tag column · title + context · due
  · owner, every track fixed but the title's), so all titles start at one x
  in every group and language: a 3px left stripe (red overdue / amber today
  / neutral) — with the tag and the due label the only colour on the row —
  then the type tag in a column sized for the widest label with ⚡ (cut with
  a tooltip, never widened; ⚡ when automatic), the title «what · company», the context line
  (latest comment in italics with a count, or the system note, then the facts
  in tabular numerals), the relative due label (date in the tooltip) and the
  owner avatar. The whole row is a stretched link to the OBJECT; hover or
  keyboard focus reveals the actions. A keyboard-focused row has an inset
  navy ring.
* **Triage**: two panes as tall as the viewport below the header, ending on
  one line, each scrolling inside itself under a pinned header (the page
  never scrolls; the selected queue item is kept in view): the queue
  (≤ 22rem, sticky group headers) left, the task right — pinned: tag + due,
  title, provenance, the «Перейти к …» button with the destination spelled
  out under it; scrolling: the comment thread (system note muted), the
  family panel, the history. Handled rows stay struck through until reload.
* **Contrast**: every text ≥ 4.5:1. The amber token is not used for text.

## Lists of work and entry forms (sales, data desk)

- **One list per desk.** What a desk must do is one table, ordered by what
  holds somebody else up; the kind of work is a column, never a tab. A row
  opens the work itself, and `WorkStepper` leads to the next one.
- **A table is pasted, never retyped.** Wherever a person may hold the rows in
  Excel (a buyer package, a statement) the form takes them, shows what it
  understood and what it could not place, and enters nothing until confirmed.
- **A long form keeps its result in view**: `EntryBar` sticks to the bottom
  with progress, the one check that matters and Save; Enter goes to the next
  field, and last period's figure stands beside the one being typed.
- **Leaving with unsaved input asks first**: `useLeaveGuard`.

## The risk report (`src/features/entities/report`)

Two faces, one document: `useRiskReport` assembles the data,
`RiskReportBody` lays it out. The A4 route `/entities/:id/report` renders it
in the print sheet; the company card's **Overview tab renders the same
document on screen** (`.rpt-embedded`: larger type, stacking below 1100px,
wide tables scroll inside the sheet; conclusion and factor bullets drill
into their tab).

One document for screen and PDF, styled by `report.css` (scoped `.rpt-*`):
a slim running header (wordmark, name, report, date) on every page, the
company's name large on the first, footer in the `@page` margin boxes with
"page x of y". Section order (3.0, 2026-12-28): what matters for the decision
(`ReportSummary`: the grade in its own colour, limits with a USD equivalent,
the score on its 0–100 scale, against / for, payments, country, sector,
sanctions, statement basis) → key figures with a bar per year → charts →
overall assessment + conclusion → what the rating is made of (a bar per
factor) → payment record on our policies → general information → freshness
banner → group key companies → balance sheet
(company, COMBINED group, commentary) → P&L → ratio tables → dynamic graphs
→ risk summary → group exposure → glossary → group structure → basis of the
report (who rated and confirmed, engine, each year's source) → disclaimer
→ legal block. (The ratio tables and everything after them open on request on
the card.)

**It opens large** (owner, 2026-12-28): `report/zoom.ts` fits the sheet to the
window, up to 180 %, and the toolbar steps it; `zoom` is applied under
`@media screen` only, so the paper never changes. Below 760 px the blocks stack
instead. Every size in `report.css` is a multiple of `--e`, the document's
pixel; the smallest type on paper is 7 pt. Statement tables print thousands or
millions, one unit per table, named in its head (`tableUnit`). Numbers come from `report/model.ts`,
sentences from `report/commentary.ts` and `report/narrative.ts`, never
from the component.

## National forms and IFRS

Statements are typed on the national form of the buyer's country (official
line codes, captions in the UI language with the original caption beneath,
"(−)" on deduction lines, live amber checks of the form's own totals and of
the IFRS cross-checks) and are always ANALYSED and SHOWN in IFRS: every
table, ratio, chart and report reads the mapped IFRS rows. The national form
stays reachable as «исходная форма» — the audit trail of what was typed —
and the statement badge names its framework (РСБУ, HGB, US GAAP…).

## Contract templates

«Шаблоны договоров» lists the insurer's .docx templates with status badges
(draft amber, active green, retired neutral), the insurer's particulars and
the placeholder reference (monospace, select-all). A draft contract is
generated from the «Договор» tab of a policy or the submission page into the
in-app editor (see «Contract drafts» below); .docx files generated before
that stay listed under «Ранее сформированные файлы».
Templates and the contract register are tabs of «Полисы» («Реестр
полисов» / «Договоры» / «Шаблоны договоров»), not sidebar items of their own.

## Contract drafts (viewer, editor, comparison)

A draft contract reads like paper and works like an object page
(`src/features/contracts`, migration 0057).

* **The «Проект договора» section** (policy «Договор» tab, submission page —
  full width) is the draft's version table: Версия · Статус · Сохранена ·
  Автор · Происхождение и шаблон · actions. Fixed widths: the status column
  reserves «Ko‘rib chiqilmoqda» (`contracts/columns.ts`, tested), the actions
  are four icon buttons — view, edit (current version, editable statuses
  only; otherwise its place stays empty), compare with the previous version,
  and the «Скачать» menu (DOCX / PDF) — so the table fits 60rem. Older
  versions show the status they last reached, or «—».
* **One layout for viewer, editor and comparison:** `DetailHeader` (eyebrow
  «Проект договора», the CD- number, the status badge, links to the policy or
  submission, the template and language; actions: the next status step as the
  one primary button, «Редактировать», «Скачать ▾», «Действия ▾»), then the
  callouts (signed, agreed, older version, stale fields, schedule changed,
  shared, conversion warnings), then two columns: a 17rem side column (the
  contents — headings and clauses with their numbers, click to jump — the
  comments, the status history) and the sheet. Below 1280px the sheet comes
  first.
* **The sheet** is page-like: white, a hairline border, `max-width: 210mm`,
  padding from the template's margins, the template's font (Arial → Arimo)
  and size. Clause numbers are drawn, not typed. Merge fields are chips (pale
  blue with a blue underline); a field whose source has moved is AMBER with a
  ring and the callout says how many; an empty field shows its path in grey
  italics on screen and nothing on paper or in the portal.
* **The editor** keeps the same sheet with a sticky compact toolbar above it
  (undo/redo · paragraph style: text, numbered clause, numbered section,
  heading, document title · bold/italic/underline · align left/centre/justify
  · bulleted/numbered list · table insert, row, column, «Таблица…» menu ·
  page break · «Вставить поле…» · field → text). Nothing in the toolbar
  appears or disappears with the selection — controls disable instead — so it
  never reflows. A status line above it says what the edit is based on and
  whether there are unsaved changes (with the time of the local copy);
  «Сохранить версию» (⌘S) asks for an optional change note.
* **The comparison**: two version pickers, «В тексте | Рядом», a one-line
  summary with the legend. Insertions are green AND underlined, deletions red
  AND struck through, changed lines carry an amber left rule — never colour
  alone. Side by side keeps the two columns aligned with blank lines; a clause
  that only moved number is not a change (its old number is the tooltip).
* **Print / PDF** is a bare page with a navy toolbar (back, «Печать или
  сохранение в PDF»); `@page` uses the template's size and margins and prints
  «page x of y» at the bottom in the document's language.
* **The portal** lists the shared drafts and shows the selected one as a
  plain sheet with «Ваши комментарии» beside it (a comment box only while
  under review).

## Commercial offers (`src/features/offers`, the document in `src/features/offers/kp`)

«Как в ДМС» (owner, October 2026): the offer is a FIXED, approved document —
the TCI brochure and the offer letter — and staff choose only its parameters
(language when it is prepared, cover, validity, whether the brochure is
appended, a short note to the client). No text editor; the words are the
template's, the facts the database's (`tci.offer_merge_data`).

* **One renderer, one page order.** `kp/render.ts` `renderOffer(params, data,
  ctx) → { title, pagesHtml }` is pure (no DOM, no i18n instance): 1 the
  brochure cover, 2 the offer letter (and its continuation pages), then the
  brochure's pages 2…9; without the brochure, the cover and the letter only.
  `offerSrcdoc` wraps the pages into the document (A4 `@page` with no margin,
  `print-color-adjust: exact`, one page per sheet). The staff screen, the print
  route, the submission's «Скачать PDF», the company card and the portal all
  render through it. Never fork it.
* **THE exception to "no HTML strings in the DOM": `OfferFrame`.** The
  document is shown ONLY in `<iframe sandbox="allow-same-origin allow-modals"
  srcdoc=…>` without `allow-scripts` — nothing inside can run, and the
  document's styles never meet the app's. ESLint (`no-restricted-syntax`)
  refuses `srcDoc` and `dangerouslySetInnerHTML` in every other file. Every
  dynamic value is escaped where it enters the markup (`kp/format.ts
  escapeHtml`); numbers and dates are formatted only from typed values
  (`formatDocumentAmount`, `formatLongDate`) in the DOCUMENT's language.
* **Fonts and colours are the app's.** Inter, OFL, served from
  `public/kp/tci/` and loaded through `<base href="/kp/tci/">` — same origin,
  no CSP change. Three covers: light with the grade dial, dark with a dotted
  globe and trade routes, blue with flow lines (`templates/art.ts`, our own
  drawings; the stored keys `white` / `navy` / `blue` are unchanged). Colours of
  the grade scale and the glow are FILLS and shapes, never text (a test
  refuses it).
* **Fixed pages, nothing overflows.** Every page is a 794 × 1123 px box.
  The letter is packed from blocks with conservative height estimates; the
  buyer table continues on further letter pages («продолжение», heads
  repeated), and the contact, the note and the closing lines stay together
  with the table's last rows. The e2e suite proves no page's content area
  overflows on extreme data in ru / en / uz. The letter pages print no page
  number; the brochure numbers its own pages.
* **The words are approved and pinned.** `templates/tciTexts.ts` quotes
  `brochure/defaultContent.ts` verbatim (test), leaves the two ⚠ statements
  of `docs/BROCHURE-CLAIMS.md` out, and the SHA-256 of the words and of the
  rendered brochure pages is pinned (`templates/tci.test.ts`).
* **The screen.** Form on the left (360 px), the live preview of every page on
  the right (stacked, scaled to the column, «Страница N из M», re-rendered
  200 ms after a change); both columns are one grid row, the preview fills its
  height. «Сохранить» makes a version; «Сохранить и отправить клиенту» saves
  and publishes where the machine allows; «Скачать PDF» prints the preview's
  own frame («В окне печати выберите «Сохранить как PDF»»). A published offer
  opens read-only until «Новая версия»; an answered or withdrawn offer, and an
  earlier version (`?v=N`), stay read-only.
* **Basis badges** on buyer limits: approved = green, indicative = grey,
  declined = red, with the footnote that only approved limits are decisions.
  A grade, an engine limit or an authority never appears (the data does not
  carry them).
* `e2e/offers/offer.spec.ts` drives the screen and the portal;
  `e2e/offers/print.spec.ts` prints the frame's document to PDF in ru/en/uz
  and expects one sheet per rendered page (`OFFER_PDF_DIR` keeps the PDFs).

## Tone of voice (Prompt 30)

The interface speaks like a careful colleague on the credit desk: plain,
exact, calm. Five rules, then ten strings in each language that show them.

1. **Say what happened, then what to do next.** An empty screen says what
   it is for and offers the next step; a refusal names the rule.
2. **Name the object.** «Отозвать запрос», never a bare «Отозвать»; uz never a
   bare «Bekor qilish» (CLAUDE.md glossary). Buttons name the outcome.
3. **No blame, no drama.** No exclamation marks, no «Ошибка!», no «You
   failed to…». The system's own limits are stated as facts.
4. **Numbers carry their unit and their baseline.** «▲ 4.2 % к началу
   месяца», «200 000 USD», «9 дней» — never a bare percentage or amount.
5. **The glossary is law.** Байер / Bayer, Страхователь / Sug‘urtalanuvchi,
   Претензия / da’vo, Диапазон рейтинга / reyting diapazoni; irreversibility
   in uz is «qaytarilmas».

| # | Situation | en | ru | uz |
|---|---|---|---|---|
| 1 | empty registry | No companies yet. Add the first one, or ask the data desk to register it. | Организаций пока нет. Добавьте первую или попросите отдел данных её зарегистрировать. | Hali tashkilotlar yo‘q. Birinchisini qo‘shing yoki ma’lumotlar bo‘limidan ro‘yxatga olishni so‘rang. |
| 2 | search found nothing | Nothing matches «{{query}}». Check the spelling, or request the company. | По запросу «{{query}}» ничего не найдено. Проверьте написание или запросите организацию. | «{{query}}» bo‘yicha hech narsa topilmadi. Yozilishini tekshiring yoki tashkilotni so‘rang. |
| 3 | primary button (create) | Create company | Создать организацию | Tashkilot yaratish |
| 4 | required field, on blur | Fill this in — it is required | Заполните — это обязательное поле | To‘ldiring — bu majburiy maydon |
| 5 | e-mail format | Enter an address like name@company.uz | Укажите адрес вида name@company.uz | name@company.uz ko‘rinishidagi manzilni kiriting |
| 6 | four-eyes refusal | You raised this request, so a colleague decides it. | Вы подали этот запрос, поэтому решение принимает коллега. | Bu so‘rovni siz yuborgansiz, shuning uchun qarorni hamkasbingiz qabul qiladi. |
| 7 | inline success | Saved | Сохранено | Saqlandi |
| 8 | irreversible confirm | Withdraw the request? This cannot be undone. | Отозвать запрос? Это действие необратимо. | So‘rovni qaytarib olasizmi? Bu amal qaytarilmas. |
| 9 | change against baseline | ▲ 4.2 % vs start of month | ▲ 4,2 % к началу месяца | ▲ 4,2 % oy boshiga nisbatan |
| 10 | unknown failure | Something went wrong on our side. Try again; if it repeats, tell the administrator. | Что-то пошло не так на нашей стороне. Повторите попытку; если повторится — сообщите администратору. | Biz tomonda nimadir noto‘g‘ri ketdi. Qayta urinib ko‘ring; takrorlansa, administratorga xabar bering. |

## Financial data display rules (apply everywhere)

* Numbers **right-aligned** with `tabular-nums` — use the `num` utility class.
* Separators (owner's decision, 2026-10-21): **comma between thousands,
  point for decimals — `1,234,567.89` — in every UI language**, on screen,
  in reports and while typing (`THOUSANDS_SEPARATOR` / `DECIMAL_SEPARATOR`
  in `src/lib/format.ts`, the only formatter — never `toLocaleString`
  inline). The one exception is a generated LEGAL document (policy
  wording), written in its language's national notation
  (`formatDocumentAmount`: `1 250 000,00` in ru/uz). Compact amounts
  (`formatCompact`: 261.37B / 261.37 млрд) for prose and key figures; full
  amounts in statement tables. A numeric table cell never wraps.
* Amounts are TYPED in `AmountInput`: grouped as you type, caret kept,
  right-aligned, the currency (or %, days) inside the field as a suffix —
  never in the label as well. A value that rounds to
  zero never prints as "-0".
* Negative values: red (`text-neg-500`) with a minus sign.
* Percentages: 1 decimal place on screen, 2 in the report.
* Dynamics: ▲/▼ indicator; **green means improvement, red means
  deterioration** — direction-aware: for expense, liability and debt lines an
  increase is deterioration (red ▲). Line directions are declared in
  `src/features/entities/financials/lines.ts`. The report follows the same
  rule (it deliberately does NOT colour every rise green).
* Changes are always read from the ORIGINAL statement currency, even when
  amounts are shown converted, so an exchange-rate move never reads as
  business dynamics.
* Null / absent values render as "—", never as 0.
* Subtotal rows bold; grand totals bold on the `accent-100` highlight.

## Validation style

Non-blocking accounting-equation warnings are amber (`warn-*`), never red;
red is reserved for hard errors. Warnings do not prevent saving — the
analyst's entered figure is the source of truth.

## Colour themes and dark mode

Two more personal settings (0082, `src/lib/uiTheme.ts`), as `data-theme`
and `data-mode` on `<html>`:

* **Colour theme** — blue (the default), salad green, teal, plum, graphite.
  A theme re-hues the brand ramp (`accent`) and the secondary one (`sky`)
  only; every step keeps its luminance, so the pairing rule and every pair
  in use hold in every theme.
* **Light / dark / auto** — dark mode replaces every colour by the one whose
  contrast with the dark card surface equals the light colour's contrast
  with white (a reflection in contrast space, `darkCounterpart`), slightly
  stretched (ratio^1.02) against 8-bit rounding. Every pair that passes in
  light passes in dark; the page is a little darker than the cards; black
  stays black and the veil under a dialog (`scrim`) stays the theme's own.
  Page and cards are ink, not grey. «Auto» follows the device and changes with it.
* **The frame follows the theme**: menu, top bar and bands are its palest tint
  in light mode and the dark page's own surface in dark mode. No surface keeps
  colours of its own any more, except a document shown on screen
  (`data-paper` — the risk report on the Overview tab, a contract), which looks
  like paper. Print routes show the house colours (blue, light) whoever
  prints, and `@media print` is always light.
* **Eye care** (0108, `data-eye`): off (default), on, or evenings
  (19:00–07:00 on the device's clock). The surfaces turn warm and a little
  dimmer, the ink warms with them; `eyeCareTokens` keeps every pair readable
  and `uiEyeCare.test.ts` measures it. It changes tokens only — no filter over
  the page. Say what it does (less blue light and glare), not that it heals:
  evidence that it reduces eye strain is thin.

Never write a colour as hex in a screen component: use a token class, or
`var(--color-…)` where a library takes a colour (Recharts, SVG). The
contrast guard (`contrast.test.ts`) audits every class in every theme and
mode; `themes.test.ts` keeps the lists in step with 0082.

## Zoom and text size

Two personal settings, AUTOMATIC until the person sets them (`autoSizes`: a
screen up to 1728 px wide gets 100 / 100 %, up to 2240 px 100 / 125 %, a larger
one 125 / 110 %, a phone 100 / 110 %) and kept per SCREEN on the server
(`ui_screens`, 0156; `src/lib/uiScale.ts`): a desktop's choice never reaches the
laptop. A window moved to another monitor takes that monitor's sizes.

* **Zoom** (0076, 100–200 %) — the root font size. Every size
  is rem and follows it; the breakpoints are container queries in rem on
  `<body>`, so the layout responds as it would to browser zoom.
* **Text size** (0081, 100 / 110 / 125 / 140 / 150 %) — only
  the type. `--ui-text` is the size × `TEXT_BASE` (1.1), so 110 %
  draws running text at 17 px; paper is pinned to 1. The seven text tokens are
  `calc(size × var(--ui-text))`; a table column grows with its text, not with
  its padding (`columnFit.ts`); a box
  that IS a line of text grows with them (`h-text-*`, `leading-text-*` —
  badges, counters); so do the widths reserved for text: table columns
  (the Table primitive), the Agenda's tag and due tracks, the sidebar, the
  hero tiles' least width (they wrap rather than cut a figure). Spacing,
  breakpoints and every other box stay at the zoom. Never size text by
  anything but a token: an inline SVG label reads `useUiTextFactor()`.

Never size text or a box in px — the contract test refuses it; hairlines and
radii stay px. Print routes hold 100 % of both. `e2e/layout/scale.spec.ts`
guards the zoom, `textSize.spec.ts` the text size (150 % at 1440 px, en / ru
/ uz: nothing cut, the page never scrolls sideways).

## Key figures and side-by-side cards

A key-figure strip shares its row EQUALLY (`flex: 1 1 0`, never narrower
than a figure), so a label that changes with a view switch moves nothing,
and each cell draws its own 1 px dividers (a gap over a background vanishes
where fractional edges snap onto one pixel). Cards side by side start on
one line: a title above the card on one side means a title above the card
on the other. `e2e/layout/switches.spec.ts` clicks every view switch on every
screen and fails on a moved cell, column or tab; `cardTops.spec.ts` fails
on cards that start at different heights.

## Guided tour (`src/features/tour`, Prompt 32)

A short walk over the real screen for the person's ACTING role (sales,
commercial underwriting, credit analysis, credit underwriting, data
management, claims, administration) and a shorter one for the portal; «What's
new» tours ride on the same mechanism (`steps/releases.ts`). Modelled on the
sister app's welcome tour — no library.

* **Steps are data** (`steps/*.ts`): `{ id, anchor, route?, titleKey,
  textKey, needsData?, openFirst? }`. An anchor is a `data-tour="…"`
  attribute on a real component, never a class; `tour.test.ts` fails on a
  step whose anchor no component carries (the Help «?» `help` and the Demo
  switch `demo-mode` belong to other workstreams and may be absent). A step
  whose anchor is not on screen is skipped (a `console.debug` in
  development); «Step n of N» leaves skipped steps out.
* **An empty list is explained, not highlighted.** `EmptyState` (and a
  list's own empty card) carries `data-tour-empty`; a `needsData` step on it
  shows a centred card with a note suggesting Demo mode. `openFirst` opens
  the first row of a list (`LinkRow`'s `data-link-row`) to show the form
  behind it — the credit decision form.
* **Fixed, in a portal on `<body>`**: the scrim is the highlight's 200 vmax
  box-shadow, the card sits below / above / beside the anchor inside the
  viewport, so nothing under it moves (`e2e/shell/tour.spec.ts` measures the
  header, sidebar and main before and after). An off-screen anchor is
  scrolled into view (instantly under reduced motion).
* **Keyboard**: focus on the card at every step, Tab stays inside it, Enter
  or → next, ← back, Esc ends it (recorded skipped); the page's own
  shortcuts are held while it is open. `role="dialog"`, labelled by the
  title, described by the text.
* **When it starts**: by itself for a tour the person has no record of (the
  acting role's on the first sign-in or in a newly held role; a «What's
  new» for someone whose first tour is older than the release), and on the
  `window` event `tci:tour:start` (`startTour()`: «Take the tour» in the user
  menu and on the portal profile, the Help page). The record is
  `tci.user_profiles.ui_tour_state` (0098), read in its own query; without
  the column the tour shows once per browser session. The e2e stub records
  every tour as completed by default, so no other spec sees it.

## Phone (below `sm`, audit 2026-12)

`phone:` is the variant below 40rem of the ROOT font size (index.css), for
what is laid out differently on a phone, not smaller.

* **The page never scrolls sideways.** `e2e/layout/phone.spec.ts` opens every
  recorded screen at 390 px in Russian and names what sticks out. Wide content
  scrolls in its own box; a one-column grid is written `grid-cols-1` (an
  implicit column grows with its content), and a button group may wrap.
* **A register's row is a card.** `Table` names each cell after its column
  (`data-label`) and `.table-stack` prints «column … value» under the first
  cell as the title. The portal stacks every table; staff screens stack the
  registers and keep the dense financial sheets as tables
  (`TablePrefsContext.stackOnPhone`).
* **Nothing depends on hover.** Row actions that fade in on a desktop are
  always visible on a phone.
* **The portal's header is one row**: the sections, the company, the language
  and sign-out are behind the menu button.
