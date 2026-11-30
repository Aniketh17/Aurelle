import { useEffect, useState } from 'react';
import { formatMoney, live, parseMoney, todayIn, uuidv7 } from '@aurelle/core';
import { merchantId, type RowOf } from '@aurelle/contracts';
import { useSettings } from '../../data/hooks.ts';
import type { LedgerData } from '../../data/ledger.ts';
import { OpRejected, submit } from '../../data/ops.ts';
import type { ShoppingData } from '../../data/shopping.ts';
import { Amount } from '../../ui/Amount.tsx';
import { Button } from '../../ui/Button.tsx';
import { AmountField, DateField, Switch } from '../../ui/Inputs.tsx';
import { guessLocation } from '../pantry/StockSheets.tsx';
import { Sheet } from '../../ui/Sheet.tsx';
import { useToast } from '../../ui/Toast.tsx';
import { AccountSelect } from '../money/fields.tsx';

/**
 * The one controlled workflow (brief §4B): confirm prices and the receipt total, then a single
 * `checkout` operation records ONE expense (split by category), the itemised purchase, price
 * history and the list updates. Nothing is saved before Confirm.
 */
export function CheckoutSheet({
  open,
  onClose,
  list,
  cart,
  S,
  L,
}: {
  open: boolean;
  onClose: () => void;
  list: RowOf<'shopping_lists'>;
  cart: RowOf<'list_items'>[];
  S: ShoppingData;
  L: LedgerData;
}) {
  const settings = useSettings();
  const toast = useToast();
  const today = todayIn(settings.timezone);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [total, setTotal] = useState('');
  const [account, setAccount] = useState('');
  const [date, setDate] = useState(today);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [stockIt, setStockIt] = useState(true);

  useEffect(() => {
    if (!open) return;
    const p: Record<string, string> = {};
    for (const i of cart) {
      const c = i.actual_price_cents ?? i.expected_price_cents;
      p[i.id] = c !== null ? formatMoney(c).slice(1) : '';
    }
    setPrices(p);
    setTotal('');
    setAccount(live(L.accounts).find((a) => a.is_spendable && !a.archived_at)?.id ?? '');
    setDate(today);
    setError(undefined);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const itemCents = cart.map((i) => parseMoney(prices[i.id] ?? '') ?? 0);
  const itemsTotal = itemCents.reduce((s, c) => s + c, 0);
  const receipt = total.trim() ? parseMoney(total) : itemsTotal;
  const diff = receipt === null ? 0 : receipt - itemsTotal;
  const store = list.store_id ? S.storeById.get(list.store_id) : undefined;

  async function confirm() {
    if (cart.some((_, k) => !(itemCents[k]! >= 0) || (prices[cart[k]!.id] ?? '').trim() === '')) return setError('Enter a price for every item (0 if it was free).');
    if (!receipt || receipt <= 0) return setError('Enter what you paid.');
    setBusy(true);
    try {
      const purchase_id = uuidv7();
      await submit('checkout', {
        purchase_id,
        txn_id: uuidv7(),
        list_id: list.id,
        store_id: list.store_id,
        merchant: store ? { id: merchantId(store.name)!, name: store.name } : null,
        account_id: account,
        date,
        items: cart.map((i, k) => {
          const product = i.product_id ? S.productById.get(i.product_id) : undefined;
          return {
            id: uuidv7(),
            list_item_id: i.id,
            product_id: i.product_id,
            name: i.name,
            quantity: i.quantity,
            unit: i.unit,
            line_total_cents: itemCents[k]!,
            category_id: product?.expense_category_id ?? 'groceries',
            price_observation_id: i.product_id ? uuidv7() : null,
            stock: stockIt && i.product_id ? { lot_id: uuidv7(), movement_id: uuidv7(), location_id: guessLocation(product), expires_on: null } : null,
          };
        }),
        adjustment_cents: diff,
        adjustment_category_id: null,
        total_cents: receipt,
      });
      const remaining = S.items.filter((x) => x.list_id === list.id && x.status === 'open').length;
      if (remaining === 0) await submit('list.upsert', { id: list.id, name: list.name, store_id: list.store_id, budget_cents: list.budget_cents, status: 'completed' });
      toast({ message: `1 expense recorded · ${formatMoney(receipt)}${remaining ? ` · ${remaining} still on the list` : ''}` });
      onClose();
    } catch (err) {
      toast({ message: err instanceof OpRejected ? err.message : 'Couldn’t check out. Nothing was recorded.', tone: 'critical' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Checkout" description={`${cart.length} ${cart.length === 1 ? 'item' : 'items'}${store ? ` at ${store.name}` : ''} — nothing is saved until you confirm.`}>
      <div className="flex flex-col gap-5 pt-3 pb-2">
        <div>
          {cart.map((i) => (
            <div key={i.id} className="flex items-center gap-3 border-b border-line py-2.5">
              <span className="min-w-0 flex-1 truncate text-[0.9375rem]">{i.name}</span>
              <AmountField label={`${i.name} price`} className="w-32 [&_label]:sr-only" value={prices[i.id] ?? ''} onChange={(v) => setPrices((p) => ({ ...p, [i.id]: v }))} />
            </div>
          ))}
          <div className="flex items-baseline justify-between pt-3">
            <span className="type-body-sm text-muted">Items total</span>
            <Amount cents={itemsTotal} />
          </div>
        </div>
        <AmountField label="Receipt total (what you paid)" large value={total} placeholder={formatMoney(itemsTotal).slice(1)} onChange={setTotal} error={error} hint="Leave empty if it matches the items." />
        {diff !== 0 && receipt !== null && (
          <p className="rounded-control bg-sunken px-4 py-3 type-body-sm text-muted">
            {formatMoney(Math.abs(diff))} {diff > 0 ? 'more than the items (bag fee, extras)' : 'less than the items (discount)'} — included in the same expense so it matches your receipt.
          </p>
        )}
        <Switch label="Put bought items in the pantry" description="Adds what you bought to your home stock. Set use-by dates in Pantry." checked={stockIt} onChange={setStockIt} />
        <div className="grid grid-cols-2 gap-3">
          <AccountSelect accounts={L.accounts} value={account} onChange={setAccount} />
          <DateField label="Date" value={date} max={today} onChange={setDate} />
        </div>
        <Button variant="primary" size="lg" full loading={busy} onClick={confirm}>
          Confirm · {formatMoney(receipt ?? 0)}
        </Button>
      </div>
    </Sheet>
  );
}
