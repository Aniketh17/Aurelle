import type { CategoryGroup } from './rows.ts';

export interface SystemCategory {
  id: string;
  name: string;
  kind: 'expense' | 'income';
  grp: CategoryGroup;
  /** lucide-react icon name */
  icon: string;
  /** design-token colour name (var(--cat-<color>)) */
  color: string;
}

/**
 * Default categories (brief §4A, plus Insurance & Household for fixed costs and supplies).
 * Seeded by migration 0002 with these exact ids; a test keeps the two in step.
 * "essential" categories count towards safe-to-spend commitments (01_PRODUCT_REQUIREMENTS §3.8).
 */
export const SYSTEM_CATEGORIES: readonly SystemCategory[] = [
  { id: 'rent', name: 'Rent', kind: 'expense', grp: 'essential', icon: 'Home', color: 'rose' },
  { id: 'groceries', name: 'Groceries', kind: 'expense', grp: 'essential', icon: 'ShoppingBasket', color: 'olive' },
  { id: 'transport', name: 'Transport', kind: 'expense', grp: 'essential', icon: 'Bus', color: 'slate' },
  { id: 'electricity', name: 'Electricity', kind: 'expense', grp: 'essential', icon: 'Zap', color: 'ochre' },
  { id: 'internet', name: 'Internet', kind: 'expense', grp: 'essential', icon: 'Wifi', color: 'teal' },
  { id: 'phone', name: 'Phone', kind: 'expense', grp: 'essential', icon: 'Smartphone', color: 'slate' },
  { id: 'insurance', name: 'Insurance', kind: 'expense', grp: 'essential', icon: 'ShieldCheck', color: 'stone' },
  { id: 'healthcare', name: 'Healthcare', kind: 'expense', grp: 'essential', icon: 'HeartPulse', color: 'rose' },
  { id: 'household', name: 'Household', kind: 'expense', grp: 'essential', icon: 'SprayCan', color: 'teal' },
  { id: 'subscriptions', name: 'Subscriptions', kind: 'expense', grp: 'lifestyle', icon: 'Repeat', color: 'plum' },
  { id: 'eating-out', name: 'Eating out', kind: 'expense', grp: 'lifestyle', icon: 'Utensils', color: 'clay' },
  { id: 'shopping', name: 'Shopping', kind: 'expense', grp: 'lifestyle', icon: 'ShoppingBag', color: 'plum' },
  { id: 'entertainment', name: 'Entertainment', kind: 'expense', grp: 'lifestyle', icon: 'Ticket', color: 'ochre' },
  { id: 'education', name: 'Education', kind: 'expense', grp: 'lifestyle', icon: 'GraduationCap', color: 'olive' },
  { id: 'other', name: 'Other', kind: 'expense', grp: 'lifestyle', icon: 'CircleDashed', color: 'stone' },
  { id: 'salary', name: 'Salary & wages', kind: 'income', grp: 'income', icon: 'Landmark', color: 'olive' },
  { id: 'other-income', name: 'Other income', kind: 'income', grp: 'income', icon: 'Coins', color: 'teal' },
];

export const SYSTEM_CATEGORY_IDS = new Set(SYSTEM_CATEGORIES.map((c) => c.id));

export function systemCategory(id: string): SystemCategory | undefined {
  return SYSTEM_CATEGORIES.find((c) => c.id === id);
}
