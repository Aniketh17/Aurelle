import Dexie, { type EntityTable } from 'dexie';
import { defaultSettings as contractDefaults, type Operation, type RowOf, type SettingsRow, type SyncedTable } from '@aurelle/contracts';

/** A local operation waiting to reach the server (D-010). */
export interface OutboxItem {
  op_id: string;
  op: Operation;
  created_at: string;
  status: 'pending' | 'rejected';
  error?: string;
}

export interface MetaItem {
  key: 'sync_cursor' | 'signed_in' | 'device_label' | 'last_synced_at' | 'last_export_at';
  value: unknown;
}

export interface FileItem {
  id: string;
  blob: Blob;
  mime: string;
  /** 0 = waiting to upload, 1 = on the server */
  uploaded: 0 | 1;
}

/** Work-in-progress forms saved on the device (e.g. onboarding resumes where you left off). */
export interface DraftItem {
  key: 'onboarding';
  value: unknown;
  updated_at: string;
}

/**
 * The device's local copy of Fintree. The UI reads only from here (local-first);
 * sync keeps it aligned with D1.
 */
export class AurelleDB extends Dexie {
  settings!: EntityTable<SettingsRow, 'id'>;
  accounts!: EntityTable<RowOf<'accounts'>, 'id'>;
  categories!: EntityTable<RowOf<'categories'>, 'id'>;
  transactions!: EntityTable<RowOf<'transactions'>, 'id'>;
  schedules!: EntityTable<RowOf<'schedules'>, 'id'>;
  budgets!: EntityTable<RowOf<'budgets'>, 'id'>;
  stores!: EntityTable<RowOf<'stores'>, 'id'>;
  people!: EntityTable<RowOf<'people'>, 'id'>;
  merchants!: EntityTable<RowOf<'merchants'>, 'id'>;
  transaction_lines!: EntityTable<RowOf<'transaction_lines'>, 'id'>;
  ious!: EntityTable<RowOf<'ious'>, 'id'>;
  settlements!: EntityTable<RowOf<'settlements'>, 'id'>;
  occurrence_states!: EntityTable<RowOf<'occurrence_states'>, 'id'>;
  balance_checks!: EntityTable<RowOf<'balance_checks'>, 'id'>;
  planned_expenses!: EntityTable<RowOf<'planned_expenses'>, 'id'>;
  products!: EntityTable<RowOf<'products'>, 'id'>;
  shopping_lists!: EntityTable<RowOf<'shopping_lists'>, 'id'>;
  list_items!: EntityTable<RowOf<'list_items'>, 'id'>;
  purchases!: EntityTable<RowOf<'purchases'>, 'id'>;
  purchase_items!: EntityTable<RowOf<'purchase_items'>, 'id'>;
  price_observations!: EntityTable<RowOf<'price_observations'>, 'id'>;
  locations!: EntityTable<RowOf<'locations'>, 'id'>;
  inventory_lots!: EntityTable<RowOf<'inventory_lots'>, 'id'>;
  inventory_movements!: EntityTable<RowOf<'inventory_movements'>, 'id'>;
  documents!: EntityTable<RowOf<'documents'>, 'id'>;
  document_links!: EntityTable<RowOf<'document_links'>, 'id'>;
  product_aliases!: EntityTable<RowOf<'product_aliases'>, 'id'>;
  user_recipes!: EntityTable<RowOf<'user_recipes'>, 'id'>;
  recipe_favourites!: EntityTable<RowOf<'recipe_favourites'>, 'id'>;
  /** Device-only copies of document images; uploaded by sync (not a synced table). */
  files!: EntityTable<FileItem, 'id'>;
  outbox!: EntityTable<OutboxItem, 'op_id'>;
  meta!: EntityTable<MetaItem, 'key'>;
  drafts!: EntityTable<DraftItem, 'key'>;

  constructor() {
    super('aurelle');
    this.version(1).stores({
      settings: 'id',
      outbox: 'op_id, created_at, status',
      meta: 'key',
    });
    this.version(2).stores({
      accounts: 'id, sort_order',
      categories: 'id, sort_order, kind',
      transactions: 'id, account_id, date, kind',
      schedules: 'id, kind',
      budgets: 'id, category_id',
      stores: 'id, sort_order',
      drafts: 'key',
    });
    this.version(3).stores({
      people: 'id, name',
      merchants: 'id, name',
      transaction_lines: 'id, transaction_id, category_id, person_id',
      ious: 'id, person_id, origin_line_id',
      settlements: 'id, iou_id, transaction_id',
      occurrence_states: 'id, schedule_id, transaction_id',
      balance_checks: 'id, account_id, date',
      transactions: 'id, account_id, date, kind, transfer_group_id',
    });
    this.version(4).stores({ planned_expenses: 'id, date, status' });
    this.version(5).stores({
      products: 'id, name, barcode',
      shopping_lists: 'id, status',
      list_items: 'id, list_id, product_id, status',
      purchases: 'id, transaction_id, list_id, date',
      purchase_items: 'id, purchase_id, product_id',
      price_observations: 'id, product_id, observed_on',
    });
    this.version(6).stores({
      locations: 'id, sort_order',
      inventory_lots: 'id, product_id, status, expires_on',
      inventory_movements: 'id, lot_id, product_id',
    });
    this.version(7).stores({
      documents: 'id, status, sha256, doc_date',
      document_links: 'id, document_id, target_id',
      product_aliases: 'id, product_id',
      files: 'id, uploaded',
    });
    this.version(8).stores({ user_recipes: 'id', recipe_favourites: 'id' });
  }
}

export const db = new AurelleDB();

/** Synced tables, by name, for generic pull handling and the planner's reader. */
export function syncedTable(name: string) {
  return (db.tables.find((t) => t.name === name) ?? null) as Dexie.Table<Record<string, unknown>, string> | null;
}

export const SYNCED_TABLE_NAMES: SyncedTable[] = [
  'settings', 'accounts', 'categories', 'transactions', 'schedules', 'budgets', 'stores',
  'people', 'merchants', 'transaction_lines', 'ious', 'settlements', 'occurrence_states', 'balance_checks', 'planned_expenses',
  'products', 'shopping_lists', 'list_items', 'purchases', 'purchase_items', 'price_observations',
  'locations', 'inventory_lots', 'inventory_movements',
  'documents', 'document_links', 'product_aliases', 'user_recipes', 'recipe_favourites',
];

export async function getMeta<T>(key: MetaItem['key']): Promise<T | undefined> {
  return (await db.meta.get(key))?.value as T | undefined;
}

export function setMeta(key: MetaItem['key'], value: unknown): Promise<string> {
  return db.meta.put({ key, value });
}

/** Defaults used until the settings row exists (before onboarding, offline first run). */
export function defaultSettings(): SettingsRow {
  return contractDefaults(new Date().toISOString());
}
