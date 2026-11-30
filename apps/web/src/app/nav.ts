import { ListChecks, Refrigerator, Sunrise, Wallet, type LucideIcon } from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}

/** Primary places (docs/02_INFORMATION_ARCHITECTURE.md §2). Capture sits between Money and Lists on mobile. */
export const NAV: readonly NavItem[] = [
  { to: '/', label: 'Today', icon: Sunrise },
  { to: '/money', label: 'Money', icon: Wallet },
  { to: '/lists', label: 'Lists', icon: ListChecks },
  { to: '/pantry', label: 'Pantry', icon: Refrigerator },
];
