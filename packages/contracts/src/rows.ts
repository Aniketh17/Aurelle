import { z } from 'zod';
import {
  AccountType,
  BudgetPeriod,
  CalendarDate,
  Cents,
  DateFormat,
  Flag,
  Frequency,
  Id,
  ShoppingFrequency,
  Theme,
  TransactionKind,
} from './primitives.ts';

/** Columns every synced row carries (DATABASE_SCHEMA.md conventions). */
const std = {
  created_at: z.string(),
  updated_at: z.string(),
  deleted_at: z.string().nullable(),
  version: z.number().int(),
};

export const SettingsRow = z.object({
  id: z.literal('me'),
  display_name: z.string().nullable(),
  theme: Theme,
  country: z.string(),
  currency: z.string(),
  timezone: z.string(),
  date_format: DateFormat,
  budget_period: BudgetPeriod,
  period_anchor_date: CalendarDate.nullable(),
  emergency_buffer_cents: Cents,
  warnings_enabled: Flag,
  warning_threshold_pct: z.number().int(),
  balance_check_interval_days: z.number().int(),
  shopping_frequency: ShoppingFrequency.nullable(),
  onboarding_completed_at: z.string().nullable(),
  ...std,
});
export type SettingsRow = z.infer<typeof SettingsRow>;

export const AccountRow = z.object({
  id: Id,
  name: z.string(),
  type: AccountType,
  currency: z.string(),
  is_spendable: Flag,
  sort_order: z.number().int(),
  archived_at: z.string().nullable(),
  ...std,
});
export type AccountRow = z.infer<typeof AccountRow>;

export const CategoryGroup = z.enum(['essential', 'lifestyle', 'income']);
export type CategoryGroup = z.infer<typeof CategoryGroup>;

export const CategoryRow = z.object({
  id: Id,
  name: z.string(),
  kind: z.enum(['expense', 'income']),
  grp: CategoryGroup,
  icon: z.string(),
  color: z.string(),
  sort_order: z.number().int(),
  is_system: Flag,
  archived_at: z.string().nullable(),
  ...std,
});
export type CategoryRow = z.infer<typeof CategoryRow>;

export const TransactionRow = z.object({
  id: Id,
  account_id: Id,
  date: CalendarDate,
  kind: TransactionKind,
  /** Signed: positive = into the account, negative = out. */
  amount_cents: Cents,
  merchant_id: Id.nullable(),
  description: z.string().nullable(),
  transfer_group_id: Id.nullable(),
  refund_of_id: Id.nullable(),
  source: z.enum(['manual', 'onboarding', 'checkout', 'receipt', 'occurrence', 'reconciliation']),
  op_id: z.string().nullable(),
  ...std,
});
export type TransactionRow = z.infer<typeof TransactionRow>;

export const ScheduleRow = z.object({
  id: Id,
  name: z.string(),
  kind: z.enum(['expense', 'income']),
  /** Always positive; direction comes from `kind`. */
  amount_cents: Cents,
  amount_is_estimate: Flag,
  category_id: Id.nullable(),
  account_id: Id.nullable(),
  frequency: Frequency,
  interval_count: z.number().int(),
  anchor_date: CalendarDate,
  month_day_rule: z.enum(['same_day', 'last_day']),
  end_date: CalendarDate.nullable(),
  active: Flag,
  ...std,
});
export type ScheduleRow = z.infer<typeof ScheduleRow>;

export const BudgetRow = z.object({
  id: Id,
  /** null = overall budget across all categories. */
  category_id: Id.nullable(),
  period_type: BudgetPeriod,
  amount_cents: Cents,
  effective_from: CalendarDate,
  ...std,
});
export type BudgetRow = z.infer<typeof BudgetRow>;

export const StoreRow = z.object({
  id: Id,
  name: z.string(),
  is_preferred: Flag,
  sort_order: z.number().int(),
  ...std,
});
export type StoreRow = z.infer<typeof StoreRow>;

export const PersonRow = z.object({
  id: Id,
  name: z.string(),
  note: z.string().nullable(),
  archived_at: z.string().nullable(),
  ...std,
});
export type PersonRow = z.infer<typeof PersonRow>;

/** Merchant memory (R4): id is derived from the normalised name, so every device agrees. */
export const MerchantRow = z.object({
  id: Id,
  name: z.string(),
  default_category_id: Id.nullable(),
  default_account_id: Id.nullable(),
  last_used_on: CalendarDate.nullable(),
  ...std,
});
export type MerchantRow = z.infer<typeof MerchantRow>;

/** Attribution of an expense / refund / income: to my category XOR to a person's share. */
export const TransactionLineRow = z.object({
  id: Id,
  transaction_id: Id,
  category_id: Id.nullable(),
  person_id: Id.nullable(),
  amount_cents: Cents,
  ...std,
});
export type TransactionLineRow = z.infer<typeof TransactionLineRow>;

export const IouRow = z.object({
  id: Id,
  person_id: Id,
  direction: z.enum(['owed_to_me', 'i_owe']),
  amount_cents: Cents,
  date: CalendarDate,
  description: z.string().nullable(),
  category_id: Id.nullable(),
  origin_line_id: Id.nullable(),
  written_off_on: CalendarDate.nullable(),
  write_off_category_id: Id.nullable(),
  ...std,
});
export type IouRow = z.infer<typeof IouRow>;

export const SettlementRow = z.object({
  id: Id,
  iou_id: Id,
  transaction_id: Id.nullable(),
  amount_cents: Cents,
  date: CalendarDate,
  ...std,
});
export type SettlementRow = z.infer<typeof SettlementRow>;

/** Only occurrences the user acted on are stored (D-004). id = "o-<schedule>-<date>". */
export const OccurrenceStateRow = z.object({
  id: Id,
  schedule_id: Id,
  due_date: CalendarDate,
  /** pending = no decision yet but carries a known amount (e.g. from a bill). */
  status: z.enum(['pending', 'paid', 'skipped']),
  expected_amount_cents: Cents.nullable(),
  transaction_id: Id.nullable(),
  ...std,
});
export type OccurrenceStateRow = z.infer<typeof OccurrenceStateRow>;

export const BalanceCheckRow = z.object({
  id: Id,
  account_id: Id,
  date: CalendarDate,
  stated_balance_cents: Cents,
  computed_balance_cents: Cents,
  adjustment_transaction_id: Id.nullable(),
  ...std,
});
export type BalanceCheckRow = z.infer<typeof BalanceCheckRow>;

export const PlannedExpenseRow = z.object({
  id: Id,
  name: z.string(),
  amount_cents: Cents,
  date: CalendarDate,
  category_id: Id.nullable(),
  status: z.enum(['planned', 'done', 'cancelled']),
  ...std,
});
export type PlannedExpenseRow = z.infer<typeof PlannedExpenseRow>;

export const UnitEnum = z.enum(['g', 'kg', 'ml', 'l', 'each']);

export const ProductRow = z.object({
  id: Id,
  name: z.string(),
  brand: z.string().nullable(),
  barcode: z.string().nullable(),
  product_category: z.string(),
  expense_category_id: Id.nullable(),
  unit: UnitEnum,
  pack_qty: z.number().nullable(),
  pack_unit: UnitEnum.nullable(),
  low_stock_threshold: z.number().nullable(),
  default_location_id: Id.nullable(),
  external_source: z.string().nullable(),
  /** Explicit mapping to a canonical ingredient; null = inferred from the name. */
  ingredient_id: z.string().nullable().default(null),
  ...std,
});
export type ProductRow = z.infer<typeof ProductRow>;

export const UserRecipeRow = z.object({
  id: Id,
  title: z.string(),
  summary: z.string().nullable(),
  servings: z.number().int(),
  minutes: z.number().int(),
  difficulty: z.enum(['easy', 'medium']),
  ingredients_json: z.string(),
  steps_json: z.string(),
  ...std,
});
export type UserRecipeRow = z.infer<typeof UserRecipeRow>;

export const RecipeFavouriteRow = z.object({ id: Id, ...std });
export type RecipeFavouriteRow = z.infer<typeof RecipeFavouriteRow>;

export const ShoppingListRow = z.object({
  id: Id,
  name: z.string(),
  store_id: Id.nullable(),
  budget_cents: Cents.nullable(),
  status: z.enum(['active', 'completed', 'archived']),
  completed_at: z.string().nullable(),
  ...std,
});
export type ShoppingListRow = z.infer<typeof ShoppingListRow>;

export const ListItemRow = z.object({
  id: Id,
  list_id: Id,
  product_id: Id.nullable(),
  name: z.string(),
  quantity: z.number(),
  unit: UnitEnum,
  priority: z.enum(['need', 'low', 'out', 'optional']),
  status: z.enum(['open', 'in_cart', 'bought', 'skipped']),
  expected_price_cents: Cents.nullable(),
  actual_price_cents: Cents.nullable(),
  purchase_item_id: Id.nullable(),
  source: z.enum(['manual', 'low_stock', 'recipe', 'scan']),
  sort_order: z.number().int(),
  ...std,
});
export type ListItemRow = z.infer<typeof ListItemRow>;

export const PurchaseRow = z.object({
  id: Id,
  transaction_id: Id,
  list_id: Id.nullable(),
  store_id: Id.nullable(),
  date: CalendarDate,
  total_cents: Cents,
  ...std,
});
export type PurchaseRow = z.infer<typeof PurchaseRow>;

export const PurchaseItemRow = z.object({
  id: Id,
  purchase_id: Id,
  product_id: Id.nullable(),
  name: z.string(),
  quantity: z.number(),
  unit: UnitEnum,
  line_total_cents: Cents,
  category_id: Id,
  ...std,
});
export type PurchaseItemRow = z.infer<typeof PurchaseItemRow>;

export const PriceObservationRow = z.object({
  id: Id,
  product_id: Id,
  store_id: Id.nullable(),
  price_cents: Cents,
  quantity: z.number(),
  unit: UnitEnum,
  observed_on: CalendarDate,
  source: z.enum(['checkout', 'receipt', 'manual']),
  ...std,
});
export type PriceObservationRow = z.infer<typeof PriceObservationRow>;

export const LocationRow = z.object({ id: Id, name: z.string(), icon: z.string(), sort_order: z.number().int(), ...std });
export type LocationRow = z.infer<typeof LocationRow>;

export const InventoryLotRow = z.object({
  id: Id,
  product_id: Id,
  location_id: Id.nullable(),
  quantity: z.number(),
  initial_quantity: z.number(),
  unit: UnitEnum,
  purchase_item_id: Id.nullable(),
  purchased_on: CalendarDate,
  expires_on: CalendarDate.nullable(),
  cost_cents: Cents.nullable(),
  status: z.enum(['active', 'depleted', 'discarded']),
  ...std,
});
export type InventoryLotRow = z.infer<typeof InventoryLotRow>;

export const InventoryMovementRow = z.object({
  id: Id,
  lot_id: Id,
  product_id: Id,
  delta: z.number(),
  reason: z.enum(['purchase', 'consume', 'cook', 'adjust', 'discard', 'expire']),
  occurred_on: CalendarDate,
  ...std,
});
export type InventoryMovementRow = z.infer<typeof InventoryMovementRow>;

export const DocumentRow = z.object({
  id: Id,
  doc_type: z.enum(['receipt', 'bill', 'invoice', 'other']),
  mime: z.enum(['image/webp', 'image/jpeg', 'image/png', 'application/pdf']),
  byte_size: z.number().int(),
  sha256: z.string(),
  captured_on: CalendarDate,
  status: z.enum(['uploaded', 'reviewed', 'linked', 'archived']),
  merchant_text: z.string().nullable(),
  doc_date: CalendarDate.nullable(),
  total_cents: Cents.nullable(),
  gst_cents: Cents.nullable(),
  extraction_json: z.string().nullable(),
  file_uploaded: Flag,
  ...std,
});
export type DocumentRow = z.infer<typeof DocumentRow>;

export const DocumentLinkRow = z.object({
  id: Id,
  document_id: Id,
  target_type: z.enum(['transaction', 'purchase', 'occurrence']),
  target_id: z.string(),
  ...std,
});
export type DocumentLinkRow = z.infer<typeof DocumentLinkRow>;

export const ProductAliasRow = z.object({ id: Id, alias_text: z.string(), product_id: Id, ...std });
export type ProductAliasRow = z.infer<typeof ProductAliasRow>;

/** Tables the client mirrors, with their row schemas. Extended phase by phase. */
export const ROW_SCHEMAS = {
  settings: SettingsRow,
  accounts: AccountRow,
  categories: CategoryRow,
  transactions: TransactionRow,
  schedules: ScheduleRow,
  budgets: BudgetRow,
  stores: StoreRow,
  people: PersonRow,
  merchants: MerchantRow,
  transaction_lines: TransactionLineRow,
  ious: IouRow,
  settlements: SettlementRow,
  occurrence_states: OccurrenceStateRow,
  balance_checks: BalanceCheckRow,
  planned_expenses: PlannedExpenseRow,
  products: ProductRow,
  shopping_lists: ShoppingListRow,
  list_items: ListItemRow,
  purchases: PurchaseRow,
  purchase_items: PurchaseItemRow,
  price_observations: PriceObservationRow,
  locations: LocationRow,
  inventory_lots: InventoryLotRow,
  inventory_movements: InventoryMovementRow,
  documents: DocumentRow,
  document_links: DocumentLinkRow,
  product_aliases: ProductAliasRow,
  user_recipes: UserRecipeRow,
  recipe_favourites: RecipeFavouriteRow,
} as const;

export const SyncedTable = z.enum([
  'settings',
  'accounts',
  'categories',
  'transactions',
  'schedules',
  'budgets',
  'stores',
  'people',
  'merchants',
  'transaction_lines',
  'ious',
  'settlements',
  'occurrence_states',
  'balance_checks',
  'planned_expenses',
  'products',
  'shopping_lists',
  'list_items',
  'purchases',
  'purchase_items',
  'price_observations',
  'locations',
  'inventory_lots',
  'inventory_movements',
  'documents',
  'document_links',
  'product_aliases',
  'user_recipes',
  'recipe_favourites',
]);
export type SyncedTable = z.infer<typeof SyncedTable>;

export type RowOf<T extends SyncedTable> = z.infer<(typeof ROW_SCHEMAS)[T]>;
