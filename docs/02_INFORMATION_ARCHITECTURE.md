# AURELLE — Information Architecture & Navigation (Phase 0)

## 1. Mental model

AURELLE is organised around the questions in brief §10, not around modules. Three "places" plus one action:

| Place | Answers | Contains |
|---|---|---|
| **Today** | How much do I have? How much can I safely spend? What's due? What needs my attention? | Safe-to-spend hero, balance, upcoming obligations, attention feed (to review, expiring, low stock, balance check, IOUs) |
| **Money** | Where did it go? Am I spending too much? Who owes me? | Activity, Budgets, Bills & income, People, Accounts, Insights, Documents |
| **Home** | What do I need to buy? What do I have? What can I cook? | Lists, Pantry, Cook |
| **＋ Capture** (action, not a place) | — | Expense · Income · Split with friends · Scan receipt · Scan barcode · Transfer · Balance check |

Settings live behind the avatar/monogram on Today (desktop: sidebar footer).

## 2. Navigation

### Mobile (primary) — bottom bar, 5 slots
```
┌─────────────────────────────────────────────┐
│  Today    Money     ( ＋ )    Lists    Pantry │
└─────────────────────────────────────────────┘
```
- **Lists** and **Pantry** are both part of *Home*, promoted to tabs because they are used in-store with one hand. **Cook** is a segment inside Pantry ("What you have" / "Cook").
- Centre **＋** opens the Capture sheet (bottom sheet, 7 actions, the most-used first; long-press = instant expense).
- Money uses a top segmented control: **Activity · Budgets · Bills · People** with an overflow for Accounts, Insights, Documents.
- Sheets (bottom drawers) for create/edit; full-screen only for multi-step flows (onboarding, checkout, receipt review).

### Desktop (≥ 1024 px) — left rail + content + context panel
```
┌──────────┬───────────────────────────────┬──────────────┐
│ AURELLE  │                               │  Context     │
│          │        Main content           │  panel       │
│ Today    │  (max ~760 px reading width   │  (detail of  │
│ Money ▸  │   for lists, wider for        │   selected   │
│ Lists    │   charts)                     │   item, or   │
│ Pantry   │                               │   upcoming)  │
│ Cook     │                               │              │
│ Docs     │                               │              │
│ ──────── │                               │              │
│ ＋ New   │                               │              │
│ Settings │                               │              │
└──────────┴───────────────────────────────┴──────────────┘
```
- ⌘/Ctrl-K command palette: search + every Capture action.
- Tablet (640–1023 px): rail collapses to icons; context panel becomes a sheet.

## 3. Sitemap
```
Onboarding (first run only; resumable)
  1 Welcome & you → 2 Starting balance → 3 Income → 4 Fixed costs
  → 5 Everyday budgets → 6 Preferences → 7 Pantry (opt) → 8 Shopping (opt) → 9 Review

Today
  ├ Safe-to-spend detail (breakdown & assumptions)
  ├ Upcoming (obligations list → occurrence → mark paid / skip)
  └ Attention feed items → their destinations

Money
  ├ Activity (transactions)  → Transaction detail (lines, IOUs, documents, linked occurrence)
  ├ Budgets                  → Category detail (spending, transactions, budget history)
  ├ Bills & income           → Schedule detail (occurrences, history)
  ├ People                   → Person detail (IOUs, settlements, "Settle up")
  ├ Accounts                 → Account detail (balance history, balance checks)
  ├ Insights                 → Trends, categories, groceries, projection, affordability check
  └ Documents                → Inbox (to review) / All → Review flow

Lists
  ├ Active lists → List (shop mode) → Checkout
  └ History (past shops)

Pantry
  ├ What you have (by location / expiring / low) → Product detail (lots, movements, prices)
  └ Cook → Suggestions → Recipe → "I cooked this" (deductions)  · Favourites · My recipes

Settings
  Profile & region · Accounts · Categories · Budget period & buffer · Locations · Stores
  · Security (passkeys, recovery, app lock) · Data (export / import / trash) · About
```

## 4. Today screen — content priority (top → bottom)
1. **Safe to spend** until *payday* — hero figure + per-day figure (forecast styling on daily). Tap → breakdown.
2. **Available balance** (actual) across spendable accounts · last balance check date.
3. **Coming up** — next 7–14 days of obligations and expected income (forecast styling), with Mark paid.
4. **Attention** — max 4 cards, dismissible: receipts to review, expiring soon, running low, IOUs outstanding, balance check due, budget nearing limit.
5. **This period** — spending vs. budget ribbon (one composite bar, categories as segments).
6. **Tonight?** — 1–2 recipe suggestions using expiring items (only if pantry is used).

Empty-state rule: sections with no data collapse to a single, inviting line — never empty chart frames.

## 5. Status vocabulary (used consistently everywhere)
| Concept | Visual language |
|---|---|
| Actual (recorded) | Solid figures, standard weight |
| Forecast / estimate | "≈" prefix, italic numerals, dashed/hatched chart areas, "Estimate" label in detail |
| Due / overdue | Warm amber / terracotta accent + text label |
| Owed to me / I owe | Directional arrows + words ("Alex owes you", "You owe Sam") |
| Needs review | Gold dot + "To review" |
