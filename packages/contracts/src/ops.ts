import { z } from 'zod';
import { OnboardingPayload } from './onboarding.ts';
import {
  AccountType,
  CalendarDate,
  Cents,
  DateFormat,
  Frequency,
  Id,
  NonNegativeCents,
  PositiveCents,
  ShoppingFrequency,
  Theme,
} from './primitives.ts';
import { CategoryGroup, SyncedTable } from './rows.ts';

const opBase = {
  op_id: z.uuid(),
  /** Client wall-clock time, informational only (server time is authoritative). */
  client_time: z.iso.datetime({ offset: true }),
};

const name = z.string().trim().min(1).max(60);
const text = z.string().trim().max(200).nullable();
const Uuid = z.uuid();

/** Fields of `settings` that can be changed after onboarding. Booleans are sent as booleans. */
export const SettingsPatch = z
  .object({
    display_name: z.string().trim().min(1).max(60).nullable().optional(),
    theme: Theme.optional(),
    timezone: z.string().min(1).max(64).optional(),
    date_format: DateFormat.optional(),
    emergency_buffer_cents: NonNegativeCents.optional(),
    warnings_enabled: z.boolean().optional(),
    warning_threshold_pct: z.number().int().min(50).max(100).optional(),
    balance_check_interval_days: z.number().int().min(1).max(60).optional(),
    shopping_frequency: ShoppingFrequency.nullable().optional(),
  })
  .strict()
  .refine((p) => Object.keys(p).length > 0, 'payload must change at least one field');
export type SettingsPatch = z.infer<typeof SettingsPatch>;

/* ------------------------------------------------------------------ */
/* Money operations (Phase 3)                                          */
/* ------------------------------------------------------------------ */

export const LineIn = z.object({
  id: Uuid,
  category_id: Id.nullable(),
  person_id: Id.nullable(),
  amount_cents: PositiveCents,
});
export type LineIn = z.infer<typeof LineIn>;

export const PersonIn = z.object({ id: Id, name });
export const MerchantIn = z.object({ id: Id, name: z.string().trim().min(1).max(80) });

const TxnFields = z.object({
  id: Id,
  account_id: Id,
  date: CalendarDate,
  kind: z.enum(['expense', 'income', 'refund', 'adjustment', 'opening_balance']),
  /** Signed: expenses negative, income/refunds positive (checked by the engine). */
  amount_cents: Cents,
  description: text,
  refund_of_id: Id.nullable(),
});

export const TxnRecordPayload = z
  .object({
    txn: TxnFields.extend({ kind: z.enum(['expense', 'income', 'refund', 'adjustment']) }),
    lines: z.array(LineIn).max(20),
    merchant: MerchantIn.nullable(),
    new_people: z.array(PersonIn).max(10),
    /** Mark a scheduled bill (or expected pay) as paid by this transaction, atomically. */
    occurrence: z.object({ schedule_id: Id, due_date: CalendarDate }).nullable(),
  })
  .strict();
export type TxnRecordPayload = z.infer<typeof TxnRecordPayload>;

export const TxnUpdatePayload = z
  .object({
    txn: TxnFields,
    lines: z.array(LineIn).max(20),
    merchant: MerchantIn.nullable(),
    new_people: z.array(PersonIn).max(10),
  })
  .strict();
export type TxnUpdatePayload = z.infer<typeof TxnUpdatePayload>;

export const IdPayload = z.object({ id: Id }).strict();

export const IouRecordPayload = z
  .object({
    iou: z.object({
      id: Id,
      person_id: Id,
      amount_cents: PositiveCents,
      date: CalendarDate,
      description: text,
      category_id: Id,
    }),
    new_people: z.array(PersonIn).max(1),
  })
  .strict();

export const SettleRecordPayload = z
  .object({
    txn_id: Id,
    account_id: Id,
    date: CalendarDate,
    person_id: Id,
    direction: z.enum(['owed_to_me', 'i_owe']),
    allocations: z.array(z.object({ id: Id, iou_id: Id, amount_cents: PositiveCents })).min(1).max(50),
  })
  .strict();
export type SettleRecordPayload = z.infer<typeof SettleRecordPayload>;

export const IouWriteOffPayload = z.object({ iou_id: Id, date: CalendarDate, category_id: Id }).strict();

export const OccurrenceSetPayload = z
  .object({
    schedule_id: Id,
    due_date: CalendarDate,
    action: z.enum(['skip', 'unskip', 'set_amount']),
    expected_amount_cents: PositiveCents.nullable().optional(),
  })
  .strict();

export const TransferRecordPayload = z
  .object({
    group_id: Id,
    out_id: Id,
    in_id: Id,
    from_account_id: Id,
    to_account_id: Id,
    amount_cents: PositiveCents,
    date: CalendarDate,
    description: text,
  })
  .strict()
  .refine((p) => p.from_account_id !== p.to_account_id, 'choose two different accounts');

export const BalanceCheckPayload = z
  .object({
    id: Id,
    account_id: Id,
    date: CalendarDate,
    stated_balance_cents: Cents,
    computed_balance_cents: Cents,
    /** Present when the user chose to record the difference as an adjustment. */
    adjustment_txn_id: Id.nullable(),
  })
  .strict();

export const PersonUpsertPayload = z.object({ id: Id, name, note: text, archived: z.boolean().optional() }).strict();

export const CategoryUpsertPayload = z
  .object({ id: Id, name, kind: z.enum(['expense', 'income']), grp: CategoryGroup, icon: z.string().max(40), color: z.string().max(20) })
  .strict();
export const CategoryArchivePayload = z.object({ id: Id, archived: z.boolean() }).strict();

export const ScheduleUpsertPayload = z
  .object({
    id: Id,
    name,
    kind: z.enum(['expense', 'income']),
    amount_cents: PositiveCents,
    amount_is_estimate: z.boolean(),
    category_id: Id.nullable(),
    account_id: Id.nullable(),
    frequency: Frequency,
    anchor_date: CalendarDate,
    end_date: CalendarDate.nullable(),
  })
  .strict();
export type ScheduleUpsertPayload = z.infer<typeof ScheduleUpsertPayload>;

export const AccountCreatePayload = z
  .object({
    id: Id,
    name,
    type: AccountType,
    is_spendable: z.boolean(),
    opening_balance_cents: Cents,
    opening_date: CalendarDate,
    opening_txn_id: Id,
  })
  .strict();
export const AccountUpdatePayload = z
  .object({ id: Id, name: name.optional(), is_spendable: z.boolean().optional(), archived: z.boolean().optional() })
  .strict();

export const BudgetSetPayload = z
  .object({
    /** null = an overall budget across all spending. */
    category_id: Id.nullable(),
    /** 0 removes the budget from this period on. */
    amount_cents: NonNegativeCents,
    period_type: z.enum(['weekly', 'fortnightly', 'monthly']),
    /** Start of the period the change applies from (earlier periods keep their budgets). */
    effective_from: CalendarDate,
  })
  .strict();

export const PlannedUpsertPayload = z
  .object({ id: Id, name, amount_cents: PositiveCents, date: CalendarDate, category_id: Id.nullable(), status: z.enum(['planned', 'done', 'cancelled']) })
  .strict();

/* ------------------------------------------------------------------ */
/* Shopping (Phase 5)                                                  */
/* ------------------------------------------------------------------ */

const Unit = z.enum(['g', 'kg', 'ml', 'l', 'each']);
const Qty = z.number().positive().max(1_000_000);

export const ProductUpsertPayload = z
  .object({
    id: Id,
    name: z.string().trim().min(1).max(80),
    brand: z.string().trim().max(60).nullable(),
    barcode: z.string().regex(/^\d{6,14}$/).nullable(),
    product_category: z.string().max(30),
    expense_category_id: Id.nullable(),
    unit: Unit,
    pack_qty: Qty.nullable(),
    pack_unit: Unit.nullable(),
    external_source: z.string().max(30).nullable(),
  })
  .strict();
export type ProductUpsertPayload = z.infer<typeof ProductUpsertPayload>;

export const ListUpsertPayload = z
  .object({ id: Id, name, store_id: Id.nullable(), budget_cents: PositiveCents.nullable(), status: z.enum(['active', 'completed', 'archived']) })
  .strict();

export const ListItemUpsertPayload = z
  .object({
    id: Id,
    list_id: Id,
    product_id: Id.nullable(),
    name: z.string().trim().min(1).max(80),
    quantity: Qty,
    unit: Unit,
    priority: z.enum(['need', 'low', 'out', 'optional']),
    status: z.enum(['open', 'in_cart', 'skipped']),
    expected_price_cents: NonNegativeCents.nullable(),
    actual_price_cents: NonNegativeCents.nullable(),
    source: z.enum(['manual', 'low_stock', 'recipe', 'scan']),
  })
  .strict();
export type ListItemUpsertPayload = z.infer<typeof ListItemUpsertPayload>;

/** One controlled workflow: one expense + itemised purchase + prices + list updates (brief §4B). */
export const CheckoutPayload = z
  .object({
    purchase_id: Id,
    txn_id: Id,
    list_id: Id.nullable(),
    store_id: Id.nullable(),
    merchant: MerchantIn.nullable(),
    account_id: Id,
    date: CalendarDate,
    items: z
      .array(
        z.object({
          id: Id,
          list_item_id: Id.nullable(),
          product_id: Id.nullable(),
          name: z.string().trim().min(1).max(80),
          quantity: Qty,
          unit: Unit,
          line_total_cents: NonNegativeCents,
          category_id: Id,
          price_observation_id: Id.nullable(),
          /** Put this item into the pantry (Phase 6). Requires a product. */
          stock: z.object({ lot_id: Id, movement_id: Id, location_id: Id.nullable(), expires_on: CalendarDate.nullable() }).nullable().optional(),
        }),
      )
      .min(1)
      .max(200),
    /** Receipt total − Σ items (bag fees, discounts, rounding). Can be negative. */
    adjustment_cents: Cents,
    adjustment_category_id: Id.nullable(),
    /** What left the account. Must equal Σ items + adjustment. */
    total_cents: PositiveCents,
  })
  .strict()
  .refine((p) => p.items.reduce((s, i) => s + i.line_total_cents, 0) + p.adjustment_cents === p.total_cents, 'Items and adjustment must add up to the total paid.');
export type CheckoutPayload = z.infer<typeof CheckoutPayload>;

/* ------------------------------------------------------------------ */
/* Inventory (Phase 6)                                                 */
/* ------------------------------------------------------------------ */

export const InventoryAddPayload = z
  .object({
    lot_id: Id,
    movement_id: Id,
    product_id: Id,
    location_id: Id.nullable(),
    quantity: Qty,
    unit: Unit,
    purchased_on: CalendarDate,
    expires_on: CalendarDate.nullable(),
    cost_cents: NonNegativeCents.nullable(),
  })
  .strict();

export const InventoryConsumePayload = z
  .object({
    product_id: Id,
    reason: z.enum(['consume', 'cook', 'discard', 'expire']),
    date: CalendarDate,
    /** Planned client-side with core `planConsumption` (FEFO); validated again by the planner. */
    allocations: z.array(z.object({ movement_id: Id, lot_id: Id, quantity: Qty })).min(1).max(50),
  })
  .strict();

export const InventoryAdjustPayload = z
  .object({
    lot_id: Id,
    movement_id: Id,
    quantity: z.number().min(0).max(1_000_000),
    expires_on: CalendarDate.nullable(),
    location_id: Id.nullable(),
    date: CalendarDate,
  })
  .strict();

export const ProductStockPayload = z
  .object({ id: Id, low_stock_threshold: z.number().min(0).max(1_000_000).nullable(), default_location_id: Id.nullable() })
  .strict();

/* ------------------------------------------------------------------ */
/* The operation union                                                 */
/* ------------------------------------------------------------------ */

const op = <T extends string, P extends z.ZodType>(type: T, payload: P) => z.object({ ...opBase, type: z.literal(type), payload });

export const Operation = z.discriminatedUnion('type', [
  op('settings.patch', SettingsPatch),
  op('onboarding.complete', OnboardingPayload),
  op('txn.record', TxnRecordPayload),
  op('txn.update', TxnUpdatePayload),
  op('txn.delete', IdPayload),
  op('txn.restore', IdPayload),
  op('iou.record', IouRecordPayload),
  op('settle.record', SettleRecordPayload),
  op('iou.write_off', IouWriteOffPayload),
  op('occurrence.set', OccurrenceSetPayload),
  op('transfer.record', TransferRecordPayload),
  op('balance.check', BalanceCheckPayload),
  op('person.upsert', PersonUpsertPayload),
  op('category.upsert', CategoryUpsertPayload),
  op('category.archive', CategoryArchivePayload),
  op('schedule.upsert', ScheduleUpsertPayload),
  op('schedule.archive', IdPayload),
  op('account.create', AccountCreatePayload),
  op('account.update', AccountUpdatePayload),
  op('budget.set', BudgetSetPayload),
  op('planned.upsert', PlannedUpsertPayload),
  op('product.upsert', ProductUpsertPayload),
  op('list.upsert', ListUpsertPayload),
  op('list_item.upsert', ListItemUpsertPayload),
  op('list_item.delete', IdPayload),
  op('checkout', CheckoutPayload),
  op('inventory.add', InventoryAddPayload),
  op('inventory.consume', InventoryConsumePayload),
  op('inventory.adjust', InventoryAdjustPayload),
  op('product.stock', ProductStockPayload),
]);
export type Operation = z.infer<typeof Operation>;
export type OperationType = Operation['type'];
export type OpOf<T extends OperationType> = Extract<Operation, { type: T }>;

/** Convert a validated settings patch to column values (booleans → 0/1). */
export function settingsPatchColumns(p: SettingsPatch): Record<string, string | number | null> {
  const out: Record<string, string | number | null> = {};
  for (const [k, v] of Object.entries(p)) {
    if (v === undefined) continue;
    out[k] = typeof v === 'boolean' ? (v ? 1 : 0) : v;
  }
  return out;
}

export const PushRequest = z.object({
  ops: z.array(z.unknown()).min(1).max(50),
});

export const OpResult = z.object({
  op_id: z.string(),
  status: z.enum(['applied', 'duplicate', 'rejected']),
  error: z.string().optional(),
});
export type OpResult = z.infer<typeof OpResult>;

export const PushResponse = z.object({ results: z.array(OpResult) });
export type PushResponse = z.infer<typeof PushResponse>;

export const Change = z.object({
  table: SyncedTable,
  row_id: z.string(),
  /** Current row, or null when the row was hard-deleted. */
  row: z.record(z.string(), z.unknown()).nullable(),
});
export type Change = z.infer<typeof Change>;

export const ChangesResponse = z.object({
  cursor: z.number().int().nonnegative(),
  changes: z.array(Change),
  has_more: z.boolean(),
});
export type ChangesResponse = z.infer<typeof ChangesResponse>;
