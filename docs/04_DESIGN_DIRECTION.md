# Fintree — Design Direction

> **Current direction (D-031, 2026-12-01): "Grove" glass.** This supersedes the Phase 0 "Atelier/Nocturne" proposal kept below for history.
>
> - **Name & mark:** *Fintree* — finance that grows. The mark is a sprout rising from a coin (seed), white on a jade glass tile with a soft top-left highlight; the wordmark is lowercase **fin**<span>tree</span> in Bricolage Grotesque with "tree" in jade. Friendly and rounded on purpose, not a corporate monogram.
> - **Material:** content sits on translucent glass cards (white ≈62 %, 22 px blur, 170 % saturation, bright 1 px rim, soft teal-tinted shadow) over a fixed pastel mesh (mint, sky, lilac, peach). Glass is used for cards, the floating tab bar, sheets and toasts, never stacked deeply. Text always sits on a fill opaque enough for WCAG AA.
> - **Colour:** ink is deep slate-teal `#1d2f35` (never black); brand jade `#0d8a67` → `#23b48c` gradient for the primary action and the capture button; semantic positive/attention/critical unchanged in meaning. Selected chips, toggles and checkboxes are jade, not black. Dark "Dusk" uses deep blue-teal paper `#0f1f27`, darker mesh and mint `#3dcca0`.
> - **Type:** Bricolage Grotesque Variable (opsz) for display and big figures; Geist Variable for interface text.
> - **Accessibility:** `prefers-reduced-transparency` and no-backdrop-filter browsers get opaque surfaces; `prefers-reduced-motion` honoured; 16 px minimum input size; jade focus ring.
> - **No** neon glows, heavy gradients on text or skeuomorphic chrome.

---

## Historical: Phase 0 proposal

> Starting point for Claude Design exploration. Final tokens are locked only after you approve a direction; after that, changing them requires approval (Rule 9).
> Guided by: Anthropic *frontend-design* (distinctive, non-generic aesthetics), Vercel *web-design-guidelines* (accessibility, interaction, forms, motion), Vercel *react-best-practices* (component architecture & performance, applied at implementation).

## 1. Concept — "A private ledger, beautifully kept"

*Aurelle* evokes **aurum** (gold) and an **aureole** (a soft glow). The product should feel like a well-made leather notebook and a calm private banker: editorial typography, warm paper, ink, and a single thread of gold that marks what matters most on each screen.

**Feel:** quiet confidence · warm · precise · unhurried.
**Not:** neon fintech, glassmorphism, purple gradients, dashboard grids of equal cards, emoji-heavy, gamified streaks.

### Signature ideas (what makes it AURELLE)
1. **The gold thread** — gold is used for *one focal element per screen* (the safe-to-spend figure, the active tab, the confirm action). Scarcity is what makes it feel luxurious.
2. **Editorial numerals** — key figures set large in a refined serif; the `$` and cents set smaller and raised, like a menu price. Lists use tabular sans figures for alignment.
3. **Actual vs. forecast as typography** — actual figures are upright and solid; forecasts are *italic*, prefixed "≈", and drawn dashed/hatched in charts. You can tell certainty at a glance, without reading labels.
4. **Hairlines, not boxes** — content separated by fine rules and whitespace (like a printed ledger), with cards reserved for interactive or elevated content.
5. **The budget ribbon** — one continuous horizontal ribbon per period, segmented by category, instead of a pile of progress bars.
6. **Monogram** — an "A" mark with a small aureole arc; used for app icon, splash and avatar fallback.

## 2. Colour tokens (proposed "Atelier" light / "Nocturne" dark)

| Token | Light | Dark | Use |
|---|---|---|---|
| `--paper` | `#F5F0E6` | `#12110F` | App background |
| `--surface` | `#FBF8F2` | `#1B1A17` | Sheets, cards, inputs |
| `--surface-sunken` | `#ECE5D8` | `#0C0B0A` | Wells, keypad, track |
| `--line` | `#DDD5C6` | `#2C2A25` | Hairlines, borders |
| `--ink` | `#1C1B18` | `#EDE6D8` | Primary text & figures |
| `--ink-muted` | `#5E594F` | `#A69E90` | Secondary text (≥ 4.5:1) |
| `--ink-faint` | `#8A8478` | `#6F695F` | Tertiary / placeholders (large or non-essential only) |
| `--gold` | `#A8844A` | `#CBA56A` | The gold thread — fills, rules, focal graphics (not small text on paper) |
| `--gold-ink` | `#7A5A2B` | `#D9B77E` | Gold-toned *text* meeting 4.5:1 |
| `--positive` (sage) | `#56664F` | `#8FA285` | Within budget, received, settled |
| `--attention` (amber) | `#A86A22` | `#D69A52` | Due soon, nearing limit |
| `--critical` (terracotta) | `#A4472F` | `#D27560` | Overdue, over budget, errors |
| `--focus` | `#1C1B18` 2 px + `--gold` 2 px offset | inverse | Keyboard focus ring |

Rules: semantic colour always paired with an icon or words; all text pairs verified ≥ 4.5:1 (large ≥ 3:1) during design-system build; category colours are a muted 8-hue set (olive, clay, slate, plum, ochre, teal-grey, rosewood, stone) tuned for both themes.
Theme follows the OS by default, with a manual override in Settings.

## 3. Typography
| Role | Proposed family | Notes |
|---|---|---|
| Display & key figures | **Newsreader** (variable, optical sizes; OFL) | Editorial serif with true italics for forecasts |
| UI & body | **Geist** (OFL) — alt: Hanken Grotesk | Clean, neutral, tabular figures (`font-variant-numeric: tabular-nums`) |
| Optional mono (codes, recovery keys) | Geist Mono | |

All fonts self-hosted WOFF2, subset to Latin.

| Token | Size / line | Family / weight |
|---|---|---|
| `display-xl` | 56/60 | Newsreader 400 (hero figure) |
| `display-l` | 40/44 | Newsreader 400 |
| `display-m` | 28/34 | Newsreader 450 |
| `title` | 20/26 | Geist 600 |
| `body` | 16/24 | Geist 400 (never smaller for inputs → avoids iOS zoom) |
| `body-sm` | 14/20 | Geist 400 |
| `caption` | 12/16 | Geist 500, +0.01em |
| `overline` | 11/14 | Geist 600, uppercase, +0.12em |

## 4. Space, shape, elevation, motion
- **Spacing scale (4 px base):** 4 · 8 · 12 · 16 · 20 · 24 · 32 · 40 · 56 · 72. Mobile side gutter 20 px; section spacing 32–40 px.
- **Radii:** 8 chips · 14 inputs & buttons · 22 cards & sheets · full for FAB/avatars.
- **Elevation:** warm, low-contrast shadows (`0 1px 2px rgb(28 27 24 / .06), 0 8px 24px rgb(28 27 24 / .06)`); dark mode uses lighter surfaces instead of shadows.
- **Touch targets:** ≥ 44×44 px; primary actions in thumb zone (bottom third).
- **Motion:** durations 120 (micro) / 200 (standard) / 320 ms (sheets); easing `cubic-bezier(.2,.8,.2,1)`; sheets spring gently; balance figures cross-fade digits on change (no slot-machine rolls). Everything respects `prefers-reduced-motion` (fades only).
- **Iconography:** Lucide, 1.5 px stroke, 20/24 px, rounded joins; no filled icons except active tab.

## 5. Core components (to design in Claude Design, build in Phase 1)
Amount (display & inline, actual/forecast variants) · Amount keypad · Button (primary-gold, secondary, quiet, destructive) · Icon button · Input / Select / Date field / Segmented control / Switch / Chip · Bottom sheet · Dialog · Toast with Undo · List row (transaction, obligation, inventory, list item) · Section header with hairline · Budget ribbon · Progress ring (small) · Stat with breakdown disclosure · Attention card · Empty state · Skeleton · Inline error · Offline banner · Bottom tab bar + Capture FAB · Desktop rail · Command palette · Stepper (onboarding) · Camera viewfinder (barcode/receipt) · Person avatar (initials) · Category glyph.

## 6. Voice & microcopy
Calm, plain, second person, never scolding. Explain financial terms inline.
- ✓ "You've used 82% of your groceries budget, with 5 days to go."  ✗ "Warning! Budget almost exceeded!"
- ✓ "≈ $140 · estimated"  ✓ "Not paid yet"  ✓ "Alex owes you $20"
- Numbers: `$1,284.60` (NZ format), dates `Tue 3 Dec` in lists, `3 December 2026` in detail.

## 7. Responsive behaviour
| Width | Layout |
|---|---|
| < 640 | Bottom tabs + FAB, single column, sheets |
| 640–1023 | Icon rail, single wide column, sheets become centred dialogs |
| ≥ 1024 | Labelled rail + content (max 760 px for lists) + context panel (360 px); hover states; ⌘K |
Safe-area insets respected (iOS home indicator, notch). Landscape phone: no layout breaks.
