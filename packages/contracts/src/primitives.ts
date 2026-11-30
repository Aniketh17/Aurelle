import { z } from 'zod';
import { isCalendarDate, isCents } from '@aurelle/core';

/** Row id: client UUIDv7, or a stable slug for system rows (e.g. category "groceries"). */
export const Id = z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/, 'invalid id');

export const CalendarDate = z.string().refine(isCalendarDate, 'must be a real date (YYYY-MM-DD)');

/** Integer cents within ±$10,000,000. */
export const Cents = z.number().refine(isCents, 'must be a whole number of cents');
export const PositiveCents = Cents.refine((c) => c > 0, 'must be more than zero');
export const NonNegativeCents = Cents.refine((c) => c >= 0, 'cannot be negative');

/** SQLite stores booleans as 0/1; rows keep that representation on every device. */
export const Flag = z.union([z.literal(0), z.literal(1)]);

export const Theme = z.enum(['system', 'light', 'dark']);
export type Theme = z.infer<typeof Theme>;

export const DateFormat = z.enum(['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD']);
export type DateFormat = z.infer<typeof DateFormat>;

export const BudgetPeriod = z.enum(['weekly', 'fortnightly', 'monthly']);
export type BudgetPeriod = z.infer<typeof BudgetPeriod>;

export const Frequency = z.enum(['weekly', 'fortnightly', 'monthly', 'yearly']);
export type Frequency = z.infer<typeof Frequency>;

export const AccountType = z.enum(['bank', 'cash', 'savings', 'credit', 'other']);
export type AccountType = z.infer<typeof AccountType>;

export const ShoppingFrequency = z.enum(['weekly', 'fortnightly', 'as_needed']);
export type ShoppingFrequency = z.infer<typeof ShoppingFrequency>;

export const TransactionKind = z.enum([
  'opening_balance',
  'income',
  'expense',
  'refund',
  'reimbursement_received',
  'settlement_paid',
  'transfer',
  'adjustment',
]);
export type TransactionKind = z.infer<typeof TransactionKind>;
