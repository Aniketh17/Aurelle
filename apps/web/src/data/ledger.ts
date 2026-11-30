import { useLiveQuery } from 'dexie-react-hooks';
import { live, type Ledger } from '@aurelle/core';
import type { RowOf } from '@aurelle/contracts';
import { db } from './db.ts';

export interface LedgerData extends Ledger {
  txns: RowOf<'transactions'>[];
  lines: RowOf<'transaction_lines'>[];
  ious: RowOf<'ious'>[];
  settlements: RowOf<'settlements'>[];
  accounts: RowOf<'accounts'>[];
  categories: RowOf<'categories'>[];
  people: RowOf<'people'>[];
  merchants: RowOf<'merchants'>[];
  schedules: RowOf<'schedules'>[];
  states: RowOf<'occurrence_states'>[];
  budgets: RowOf<'budgets'>[];
  checks: RowOf<'balance_checks'>[];
  planned: RowOf<'planned_expenses'>[];
  categoryById: Map<string, RowOf<'categories'>>;
  personById: Map<string, RowOf<'people'>>;
  accountById: Map<string, RowOf<'accounts'>>;
  /** Ids of live, unarchived, spendable accounts. */
  spendable: Set<string>;
}

/** The whole ledger from IndexedDB, live. Small enough for one person to load at once. */
export function useLedger(): LedgerData | undefined {
  return useLiveQuery(async () => {
    const [txns, lines, ious, settlements, accounts, categories, people, merchants, schedules, states, budgets, checks, planned] = await Promise.all([
      db.transactions.toArray(),
      db.transaction_lines.toArray(),
      db.ious.toArray(),
      db.settlements.toArray(),
      db.accounts.orderBy('sort_order').toArray(),
      db.categories.orderBy('sort_order').toArray(),
      db.people.orderBy('name').toArray(),
      db.merchants.toArray(),
      db.schedules.toArray(),
      db.occurrence_states.toArray(),
      db.budgets.toArray(),
      db.balance_checks.toArray(),
      db.planned_expenses.toArray(),
    ]);
    return {
      txns,
      lines,
      ious,
      settlements,
      accounts,
      categories,
      people,
      merchants,
      schedules,
      states,
      budgets,
      checks,
      planned,
      categoryById: new Map(categories.map((c) => [c.id, c])),
      personById: new Map(people.map((p) => [p.id, p])),
      accountById: new Map(accounts.map((a) => [a.id, a])),
      spendable: new Set(live(accounts).filter((a) => a.is_spendable && !a.archived_at).map((a) => a.id)),
    };
  }, []);
}
