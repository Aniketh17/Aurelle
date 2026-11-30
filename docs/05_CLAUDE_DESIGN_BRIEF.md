# AURELLE — Claude Design Brief (initial UI exploration)

**How to use:** In Claude Design, paste **Prompt 0 (context)** once at the start of the project, then run prompts 1 → 10 in order. Approve the design system (Prompt 1) before generating screens; every later prompt says "use the approved AURELLE design system". Export or screenshot approved screens into `docs/design/` (one folder per prompt) so implementation can reference them.

---

## Prompt 0 — Project context (paste first)

```
You are designing AURELLE, a private, single-user, mobile-first PWA for personal life
management in Auckland, New Zealand (NZD). It connects: personal finance & budgets,
bills/recurring obligations, money owed between friends, shopping lists, a household
pantry/inventory, recipes based on what's in the pantry, and receipt scanning.

Concept: "A private ledger, beautifully kept." Luxury, calm, clarity, trust, sophistication.
Warm paper, ink, editorial serif numerals, hairline rules, and ONE thread of gold per
screen marking the most important element. It must NOT look like a SaaS admin dashboard,
a spreadsheet, a template, a neon fintech app, or generic AI output (no purple gradients,
no glassmorphism, no grids of identical cards, no emoji).

Non-negotiable product rules the UI must express:
1. Actual vs forecast are visually distinct everywhere: actual = upright, solid;
   forecast/estimate = italic numerals, "≈" prefix, dashed or hatched in charts.
2. Scheduled bills are NOT paid until the user marks them paid.
3. Spending ≠ cash out: when I pay $60 for three people, my spending is $20 and
   friends owe me $40. Reimbursements are not income.
4. Nothing extracted by OCR/barcode is saved without confirmation.
5. Capturing an expense must take ~5 seconds.
6. Calm tone. Warnings are informative, never alarming. Colour is never the only signal.

Apply: Anthropic frontend-design principles (distinctive, intentional aesthetics),
Vercel Web Interface Guidelines (WCAG 2.2 AA contrast, 44px touch targets, visible focus,
reduced-motion, proper form behaviour, 16px inputs), and design components that map
cleanly to reusable React components.

Primary target: iPhone/Android ~390×844. Also provide desktop (1440×900) where asked.
Locale: en-NZ, $1,284.60, "Tue 3 Dec". Today in all mockups: Tuesday 1 December 2026.

CONSISTENT SAMPLE DATA (use everywhere; numbers must add up):
- Display name: Ari
- Accounts: Everyday (bank) $1,284.60 · Cash $40.00 · both spendable
- Income: Salary $1,150.00 fortnightly, next Thu 10 Dec (expected)
- Budget period: fortnightly (26 Nov – 9 Dec). Emergency buffer $300
- Bills: Rent $290 weekly (Fri 4 Dec, Fri 11 Dec) · Spotify $18.99 (Tue 8 Dec) ·
  Electricity ≈ $140 estimated (Sat 12 Dec) · Internet $75 (Tue 15 Dec) · Phone $35 (Sun 20 Dec)
- Budgets this period (spent / budget): Groceries $96.40/$220 · Transport $22/$60 ·
  Eating out $46/$80 · Shopping $12/$60 · Entertainment $0/$40
- People: Alex owes you $20.00 · Jordan owes you $34.50 · You owe Sam $25.00
- Safe to spend until payday (Thu 10 Dec) = $529.01  (≈ $58.78/day, 9 days)
  breakdown: $1,324.60 available − $300 buffer − $290 rent (4 Dec) − $18.99 Spotify
  − $123.60 groceries left − $38.00 transport left − $25.00 owed to Sam
- Recent: Pak'nSave $84.20 Groceries (Sat 28 Nov) · AT HOP top-up $20 Transport ·
  Dinner at Gochu $60 split 3 ways (your share $20, Alex $20, Jordan $20)
- Pantry: Baby spinach 120 g (expires Wed 2 Dec) · Milk 2 L (expires Thu 3 Dec) ·
  Eggs ×8 · Jasmine rice 1.4 kg · Paneer 200 g · Frozen peas 500 g (freezer) ·
  Laundry liquid (running low)
- Shopping list "Weekly shop" · Pak'nSave · budget $90: Bananas 1 kg (need) ·
  Bread (out) · Milk 2 L (low) · Dish soap (need) · Feta 200 g (optional)
- Recipes: Spinach & feta omelette — have 4/5, missing feta ≈ $4.50, uses spinach expiring
  tomorrow · Egg fried rice with peas — have everything · 25 min · easy
```

---

## Prompt 1 — Design system & direction (approve before anything else)

```
Create the AURELLE design system. Explore THREE distinct directions side by side, each
shown as a style tile (colour, type, components) plus the same Today screen:
 A) "Atelier" — warm ivory paper (#F5F0E6), ink (#1C1B18), muted gold (#A8844A),
    sage/amber/terracotta semantics; Newsreader serif display + Geist UI. (Proposed lead.)
 B) "Nocturne" — dark-first: near-black warm charcoal, champagne gold, same type.
 C) A third direction of your choosing that still fits "private ledger, luxury, calm"
    but differs meaningfully (e.g. cooler porcelain + deep navy ink, or a different serif).

For the chosen system define: colour tokens (light + dark) with contrast ratios, type
scale (display-xl 56 … overline 11), spacing (4px base), radii, elevation, motion
durations/easing, iconography (Lucide 1.5px), and these components with all states
(default, hover, pressed, focus, disabled, loading, error):
Amount (actual & forecast variants, large & inline), amount keypad, buttons
(primary-gold, secondary, quiet, destructive), inputs, date field, segmented control,
switch, chips, bottom sheet, dialog, toast with Undo, list rows (transaction, bill,
inventory item, shopping item), section header with hairline, budget ribbon, attention
card, empty state, skeleton, offline banner, bottom tab bar with centre Capture button,
desktop rail, command palette, onboarding stepper, person avatar, category glyphs
(13 categories: Rent, Groceries, Transport, Electricity, Internet, Phone, Subscriptions,
Eating out, Shopping, Healthcare, Entertainment, Education, Other).
Also design the app icon/monogram: an "A" with a subtle aureole arc.
```
**Accept when:** one direction chosen; tokens have contrast ratios; forecast vs actual is unmistakable; gold appears once per screen.

## Prompt 2 — Onboarding (mobile, 9 steps + resume)

```
Using the approved AURELLE design system, design the first-run onboarding as a calm,
conversational flow — one question group per screen, never a long form. Screens:
Welcome (name; NZ / NZD / Pacific/Auckland / DD/MM/YYYY pre-filled and changeable) →
Starting balance ("What does your bank app show right now?", as-of date, optional extra
accounts like Cash/Savings) → Income (none / regular with amount, frequency, next date /
irregular; add multiple) → Fixed costs (chips: Rent, Electricity, Internet, Phone,
Transport pass, Subscriptions, Other — each expands to amount, fixed vs estimated,
frequency, next due date) → Everyday budgets (Groceries, Transport, Eating out, Shopping,
Entertainment, Other; each skippable, with a one-line explanation) → Preferences (budget
period weekly/fortnightly/monthly, emergency buffer with explanation, warnings toggle
& threshold) → Pantry (optional: start empty / pick common essentials / later) →
Shopping (optional: preferred stores, frequency) → Review (grouped summary, every row
editable; clearly labelled "Opening balance — actual" vs "Scheduled — not yet paid").
Show progress subtly, Back always available, "Skip for now" on optional steps,
a "Resume where you left off" screen, inline validation, and a quiet completion moment
that leads to Today. Include a short explanation pattern ("What does this mean?") for
financial terms.
```
**Accept when:** no screen has more than ~3 inputs; essentials-only path (steps 1–2 + review) is obvious.

## Prompt 3 — Today (mobile + desktop, with states)

```
Design the Today screen (mobile 390 and desktop 1440). Priority top → bottom:
1) Safe to spend until payday: hero figure $529.01 in display serif with the gold thread,
   "≈ $58.78 a day · 9 days to Thu 10 Dec" (forecast styling), tappable.
2) Available balance $1,324.60 (actual) · "Balance checked 6 days ago".
3) Coming up (next 14 days): Rent $290 Fri, Spotify $18.99 Tue, Payday ≈ $1,150 Thu
   (expected income, forecast style), Electricity ≈ $140 Sat — each with "Mark paid".
4) Attention (max 4, dismissible): Spinach expires tomorrow · Laundry liquid running low ·
   Jordan owes you $34.50 · 1 receipt to review.
5) This period: budget ribbon ($176.40 of $460 everyday budget) with category segments.
6) Tonight?: Spinach & feta omelette (uses spinach expiring tomorrow; missing feta ≈ $4.50).
Also design: the Safe-to-spend breakdown sheet (each line of the calculation, assumptions,
"expected income is not counted"); a minimal-data version (user only did onboarding
steps 1–2); skeleton loading; offline banner; and the desktop layout with left rail,
main column and right context panel (Coming up + People).
```
**Accept when:** the eleven "success questions" that apply to Today are answerable without scrolling more than ~1.5 screens.

## Prompt 4 — Capture: expense, income, split, transfer

```
Design the Capture flow. Centre ＋ opens a bottom sheet: Expense, Income, Split with
friends, Scan receipt, Scan barcode, Transfer, Balance check. Then design:
- Quick expense: large keypad amount, merchant field with suggestions (merchant remembers
  category & account), category chips, date (defaults today), account, note, Save.
  Achievable in 3 taps + amount.
- Smart match prompt: after entering $290 Rent → "Mark Rent · due Fri 4 Dec as paid
  with this?" (accept / no, separate expense).
- Split: $60 Dinner at Gochu → split evenly / by amount / by share between Me, Alex,
  Jordan; result shows "Your spending: $20 · Friends owe you: $40 · Leaves your account: $60".
- "Someone else paid": Sam paid $75 for three, you owe $25 → "Your spending: $25 ·
  Your balance: unchanged".
- Income, Transfer (Everyday → Cash $40), Balance check (enter bank balance, show
  difference, offer "Record as adjustment").
- Success toast with Undo.
```

## Prompt 5 — Money

```
Design Money with a top segmented control: Activity · Budgets · Bills · People
(overflow: Accounts, Insights, Documents).
- Activity: transactions grouped by day with daily totals; split transactions show
  "your share"; filters (account, category, person, kind); search; transaction detail
  (lines, who owes what, linked bill occurrence, attached receipt, edit, delete with Undo).
- Budgets: period header (26 Nov – 9 Dec, 9 days left), the ribbon, each category with
  spent / budget / remaining, committed fixed costs shown separately; category detail.
- Bills & income: schedules list and a calendar-like timeline; occurrence states
  upcoming / due / overdue / paid / skipped; estimated amounts in forecast style.
- People: Alex, Jordan (owe you), Sam (you owe); person detail with history and
  "Settle up" (partial amounts allowed). Make clear reimbursements are not income.
- Accounts: balances and balance-check history.
Mobile + desktop for Activity and Budgets.
```

## Prompt 6 — Lists & checkout (in-store, one-handed)

```
Design Lists: the "Weekly shop" list grouped by priority (Out, Need, Low, Optional) with
quantities/units and expected prices; add item (search, recent products, scan barcode);
Shop mode optimised for one hand in a supermarket — large tick targets, enter actual
price on tick, running cart total vs list budget $90 vs groceries remaining $123.60;
add unplanned item; Checkout sheet: store, date, account, item totals by category,
receipt total entry with difference handling ("$1.20 difference — add as Other / spread"),
"Add bought items to pantry" toggle with expiry prompts, single Confirm. Then a quiet
success state: "1 expense recorded · 5 items added to pantry". Also: barcode scan
viewfinder, product found (Open Food Facts) confirmation, product not found → manual.
```
**Accept when:** checkout clearly creates one expense; nothing is saved before Confirm.

## Prompt 7 — Pantry & Cook

```
Design Pantry with segments "What you have" and "Cook".
- What you have: views by location (Fridge, Freezer, Pantry, Bathroom, Laundry), Expiring
  soon, Running low; item rows showing quantity with proper units (120 g, 2 L, ×8, 1.4 kg),
  expiry chips; quick actions: use some (stepper with units), mark used up, discard
  (records waste), add to list; product detail with lots (two milks, different expiry),
  movement history and price history.
- Cook: ranked suggestions with reasons ("Uses spinach expiring tomorrow · missing 1 ≈ $4.50",
  "You have everything"); filters (time, difficulty, favourites); recipe detail with
  ingredients marked have / missing / staple, steps, "Add missing to list",
  "I cooked this" → editable proposed deductions → confirm.
```

## Prompt 8 — Receipt review

```
Design receipt capture and review: camera framing guide, processing state (on-device OCR,
private), review screen with the receipt image (zoomable) and extracted fields below —
merchant, date, total, GST, line items — low-confidence fields highlighted for correction,
raw OCR line shown under each mapped item ("PANEER BLK 200G" → Paneer, remembered).
Duplicate detection: "Matches Pak'nSave $84.20 on Sat 28 Nov — Attach to it?" with
Attach (no new expense) / Create new / Just file it. Also a Documents inbox and a bill
upload that updates the estimated Electricity amount.
```

## Prompt 9 — Insights & affordability

```
Design Insights: spending this period vs last (calm comparison), category breakdown,
weekly spending, grocery trend (with waste cost), income vs expenses, end-of-period
projection chart where actual is solid and forecast is dashed/hatched with an uncertainty
band. Every figure has "How is this calculated?" showing source records and assumptions.
Also design the Affordability check: enter $180 (headphones) → result "Tight" with
safe-to-spend before/after, what it would leave per day, and when it becomes comfortable
(forecast). Avoid generic chart styling: thin strokes, muted category palette, direct labels.
```

## Prompt 10 — States library & responsive check

```
Produce a states sheet for AURELLE: empty states for Activity, Budgets, Bills, People,
Lists, Pantry, Cook, Documents (each inviting one clear first action, no empty charts);
loading skeletons; inline field errors; failed sync ("3 changes waiting to sync"),
offline mode banner; destructive confirmation; permission denied for camera with a
manual-entry fallback; and a responsive sheet showing Today, Activity and Lists at
390, 768 and 1440 widths, in light and dark.
```

---

## Hand-off checklist (end of Claude Design work)
- [ ] Direction chosen; final tokens exported (colours, type, spacing, radii, motion).
- [ ] Component inventory with states.
- [ ] Screens for prompts 2–9 (mobile), desktop for Today/Money/Lists.
- [ ] States library (prompt 10).
- [ ] Saved under `docs/design/` and any deviations from [04_DESIGN_DIRECTION.md](04_DESIGN_DIRECTION.md) noted in [DECISIONS.md](DECISIONS.md).
