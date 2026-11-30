import {
  Bus,
  CircleDashed,
  Coins,
  GraduationCap,
  HeartPulse,
  Home,
  Landmark,
  Repeat,
  ShieldCheck,
  ShoppingBag,
  ShoppingBasket,
  Smartphone,
  SprayCan,
  Ticket,
  Utensils,
  Wifi,
  Zap,
  type LucideIcon,
} from 'lucide-react';

/** Icon names stored in data (categories.icon, presets) → components. Explicit imports keep the bundle small. */
const ICONS: Record<string, LucideIcon> = {
  Bus,
  CircleDashed,
  Coins,
  GraduationCap,
  HeartPulse,
  Home,
  Landmark,
  Repeat,
  ShieldCheck,
  ShoppingBag,
  ShoppingBasket,
  Smartphone,
  SprayCan,
  Ticket,
  Utensils,
  Wifi,
  Zap,
};

export function iconFor(name: string | undefined): LucideIcon {
  return (name && ICONS[name]) || CircleDashed;
}

/** Category colour token name → CSS colour. */
export function catColor(name: string | undefined): string {
  return `var(--cat-${name ?? 'stone'})`;
}
