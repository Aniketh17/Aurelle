# AURELLE — User Journeys & Data Flows (Phase 0)

Each journey lists: trigger → steps → records written → acceptance check. Diagrams are Mermaid (render in VS Code / GitHub).

---

## J1. First run — onboarding to a usable dashboard
**Trigger:** first open after passkey registration.
1. Welcome: name, region defaults pre-filled (NZ / NZD / Pacific/Auckland / DD/MM/YYYY). One screen.
2. Starting balance: "What does your bank app show right now?" + "as of" date (default today). Optional: add Cash / Savings accounts.
3. Income: none / regular (amount, frequency, next date) / irregular. Add more.
4. Fixed costs: chips for Rent, Electricity, Internet, Phone, Transport pass, Subscriptions, Other → each opens a small card (amount, fixed/estimated, frequency, next due date).
5. Everyday budgets: Groceries, Transport, Eating out, Shopping, Entertainment, Other — each with "Skip" and an explanation of what a budget means.
6. Preferences: budget period (default = income frequency), emergency buffer, warnings on/off & threshold.
7. Pantry (optional): empty / pick common essentials / later.
8. Shopping (optional): preferred stores, shopping frequency.
9. Review: grouped summary, every row editable; clear labels "Opening balance (actual)", "Scheduled — not yet paid".

**Writes (on confirm, one atomic op):** settings, accounts, `opening_balance` transactions, schedules, budgets, stores, products/lots (if any). Progress saved locally after each step.
**Accept:** quitting at step 3 and returning resumes at step 3; finishing only steps 1–2 yields a working Today with balance and "Set up bills" prompt.

---

## J2. Everyday expense (the 5-second path)
1. Tap ＋ → Expense (or long-press ＋).
2. Keypad amount → merchant field with suggestions (merchant memory pre-fills category + account) → Save.
3. If a due/overdue occurrence matches (same category, amount ±10 %, ±5 days): inline prompt "Mark *Rent · due Tue 3 Dec* as paid with this?".

**Writes:** 1 transaction + 1 "mine" line (+ occurrence link if accepted).
**Accept:** balance, category spending and safe-to-spend update immediately (offline too).

---

## J3. Shared meal & reimbursement
```mermaid
sequenceDiagram
  participant U as Me
  participant A as AURELLE
  U->>A: Expense $60 · Eating out · "Split"
  A->>U: Split sheet: Me / Alex / Sam (even, $20 each)
  U->>A: Confirm
  A->>A: Txn −$60 (bank) · lines: Mine $20 Eating out, Alex $20, Sam $20
  A->>A: IOUs: Alex owes $20, Sam owes $20
  Note over A: Balance −$60 · Spending +$20
  U->>A: Alex paid me $20 (People → Alex → Settle up)
  A->>A: Txn +$20 reimbursement_received · settlement → Alex IOU
  Note over A: Balance +$20 · Income unchanged · Alex settled
```
**Reverse case:** Sam paid $75 for three, I owe $25 → IOU i_owe $25 (Eating out). Balance unchanged, spending +$25. Later "Pay Sam" → Txn −$25 `settlement_paid`, spending unchanged.
**Accept:** engine tests reproduce exactly these numbers (Phase 3).

---

## J4. Rent obligation lifecycle
```mermaid
stateDiagram-v2
  [*] --> Upcoming: schedule generates (virtual)
  Upcoming --> Due: date = today
  Due --> Overdue: date passed, unpaid
  Upcoming --> Paid: linked to transaction
  Due --> Paid: linked to transaction
  Overdue --> Paid: linked to transaction
  Upcoming --> Skipped: user skips
  Due --> Skipped
  Paid --> Due: unlink (transaction kept)
```
- "Mark paid" from Coming up creates the transaction pre-filled with the scheduled amount (editable) **and** links it — one record.
- Recording rent manually triggers the J2 match prompt instead of creating an orphan.

---

## J5. Grocery run: list → shop → checkout → pantry
```mermaid
flowchart LR
  L[Shopping list<br/>need/low/out/optional] --> S[Shop mode<br/>tick items, enter prices,<br/>add extras, scan]
  S --> C[Checkout sheet<br/>store, date, account,<br/>total = Σ items ± adjustment]
  C -->|one idempotent op| T[(1 Transaction<br/>lines by category)]
  C --> I[(Inventory lots<br/>+ movements)]
  C --> P[(Price history)]
  C --> LS[(List items → bought)]
  R[Receipt photo, later] -.attach, no new txn.-> T
```
- Checkout total mismatch (e.g. discounts, bag fee) → "Difference $1.20 — add as *Other* line / spread across items".
- Non-food items default to *Shopping* or *Household* category per product.
**Accept (Phase 5/6 gates):** one checkout = exactly one transaction; retrying the same op ID returns the same transaction; lots quantities equal purchased quantities.

---

## J6. Receipt after the fact (attach, don't duplicate)
1. ＋ → Scan receipt (camera / file). Compressed and stored locally; OCR runs in a worker thread.
2. Review screen: image on top, extracted fields below (merchant, date, total, GST, lines), low-confidence fields highlighted.
3. AURELLE searches for matching transactions → "We found *Pak'nSave · $84.20 · Sat*. Attach to it?"
   - **Attach** → document linked; optional: enrich lines / add to pantry.
   - **Create new** → transaction + (optional) inventory, as in checkout.
   - **Just file it** → stored, unlinked.

**Accept (Phase 7 gate):** attaching never changes balance; same image twice is detected by hash.

---

## J7. Bill upload (utility / internet invoice)
Upload → extract amount & due date → match to schedule occurrence ("Electricity · estimated $140 · due 12 Dec") → update that occurrence's **expected amount** (forecast becomes known) → later mark paid.

---

## J8. "What can I cook tonight?"
```mermaid
flowchart TD
  INV[(Active lots)] --> M[Match engine]
  ING[(Ingredients + synonyms<br/>+ staples)] --> M
  REC[(Recipes)] --> M
  PR[(Last prices)] --> M
  M --> RANK[Rank: coverage → missing count →<br/>expiring bonus → missing cost]
  RANK --> UI[Suggestions with reasons]
  UI -->|Add missing| SL[(Shopping list items, source=recipe)]
  UI -->|I cooked this| D[Proposed deductions → confirm] --> MOV[(Movements: cook)]
```

---

## J9. Affordability check
＋ → "Can I afford…?" (or Insights) → amount (+ optional date) → result: Comfortable / Tight / Not now, with the safe-to-spend breakdown before and after, and the first date it becomes comfortable (if income is scheduled — labelled forecast).

---

## J10. Weekly balance check (reconciliation)
Today card "Balance check — last done 9 days ago" → enter bank app balance → difference shown → options: "Find it" (shows unreviewed/recent items) or "Record difference as adjustment". Last-check date displayed with balance.

---

## J11. Expiring & running low
Daily derived (no server job needed): lots with expiry ≤ 3 days → Attention card → actions: Cook with it / Mark used / Discard (records waste cost). Low stock → "Add to list".

---

## Core data flow (whole system)
```mermaid
flowchart TB
  subgraph Capture
    E[Manual entry] ; SC[Barcode] ; RC[Receipt OCR] ; CO[Checkout] ; OB[Onboarding]
  end
  subgraph Ledger
    TX[(Transactions + lines)] ; IOU[(IOUs + settlements)] ; SCH[(Schedules + occurrence states)] ; BUD[(Budgets)]
  end
  subgraph Household
    PRD[(Products/Ingredients)] ; LOT[(Lots + movements)] ; LST[(Lists)] ; RCP[(Recipes)]
  end
  DOC[(Documents)] -.links.-> TX
  E --> TX ; OB --> TX & SCH & BUD
  CO --> TX & LOT & LST
  RC --> DOC --> TX & LOT
  SC --> PRD
  TX --> IOU
  SCH -.paid via link.-> TX
  TX & SCH & BUD & IOU --> CORE{{Core engine<br/>pure TS: balances, budgets,<br/>safe-to-spend, projections}}
  LOT & RCP & PRD --> MATCH{{Match engine}}
  CORE --> VIEWS[Today · Money · Insights]
  MATCH --> COOK[Cook] --> LST
```
