import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, Circle, CircleDashed, CircleDot, Clock, Heart, Minus } from 'lucide-react';
import {
  BUILT_IN_RECIPES,
  INGREDIENT_BY_ID,
  formatMoney,
  live,
  pantryByIngredient,
  suggestRecipes,
  uuidv7,
  type Recipe,
  type RecipeLine,
  type RecipeMatch,
} from '@aurelle/core';
import { db } from '../../data/db.ts';
import { compareGroceryItem, pickOfferForStore } from '../../data/grocery.ts';
import { useSettings } from '../../data/hooks.ts';
import { OpRejected, submit } from '../../data/ops.ts';
import type { ShoppingData } from '../../data/shopping.ts';
import { cn } from '../../lib/cn.ts';
import { Amount } from '../../ui/Amount.tsx';
import { Button } from '../../ui/Button.tsx';
import { EmptyState } from '../../ui/EmptyState.tsx';
import { Segmented } from '../../ui/Segmented.tsx';
import { Sheet } from '../../ui/Sheet.tsx';
import { useToast } from '../../ui/Toast.tsx';
import { ingredientOf, planCookDeductions, stockEntries, type Deduction } from './cooking.ts';

type View = 'suggested' | 'now' | 'favourites';

export function CookTab({ S, today }: { S: ShoppingData; today: string }) {
  const userRecipes = useLiveQuery(async () => live(await db.user_recipes.toArray()), []);
  const favs = useLiveQuery(async () => new Set(live(await db.recipe_favourites.toArray()).map((f) => f.id)), []);
  const [view, setView] = useState<View>('suggested');
  const [quick, setQuick] = useState(false);
  const [open, setOpen] = useState<RecipeMatch | null>(null);

  const matches = useMemo(() => {
    const recipes: Recipe[] = [
      ...BUILT_IN_RECIPES,
      ...(userRecipes ?? []).map((r) => ({
        id: r.id,
        title: r.title,
        summary: r.summary ?? '',
        servings: r.servings,
        minutes: r.minutes,
        difficulty: r.difficulty,
        tags: ['yours'],
        lines: JSON.parse(r.ingredients_json) as RecipeLine[],
        steps: JSON.parse(r.steps_json) as string[],
        builtIn: false,
      })),
    ];
    const pantry = pantryByIngredient(stockEntries(S.lots, S.productById));
    // Your own last price for an ingredient beats the seed estimate.
    const priceOf = (ingredientId: string) => {
      const pids = new Set(S.products.filter((p) => ingredientOf(p) === ingredientId).map((p) => p.id));
      return S.prices.filter((x) => pids.has(x.product_id)).sort((a, b) => b.observed_on.localeCompare(a.observed_on))[0]?.price_cents;
    };
    return suggestRecipes(recipes, pantry, { today, expiringWithinDays: 3, priceOf });
  }, [S, userRecipes, today]);

  const shown = matches
    .filter((m) => (view === 'now' ? m.canMake : view === 'favourites' ? favs?.has(m.recipe.id) : true))
    .filter((m) => !quick || m.recipe.minutes <= 20);
  const hasPantry = S.lots.some((l) => l.status === 'active' && l.quantity > 0);

  return (
    <>
      <Segmented
        label="Recipes"
        value={view}
        onChange={setView}
        options={[
          { value: 'suggested', label: 'Suggested' },
          { value: 'now', label: 'Can make now' },
          { value: 'favourites', label: 'Favourites' },
        ]}
        className="mb-3"
      />
      <label className="mb-6 inline-flex items-center gap-2 type-body-sm text-muted">
        <input type="checkbox" className="size-4.5 accent-[var(--gold)]" checked={quick} onChange={(e) => setQuick(e.target.checked)} /> 20 minutes or less
      </label>
      {!hasPantry && <p className="mb-4 rounded-control bg-sunken px-4 py-3 type-body-sm text-muted">Your pantry is empty, so everything shows what you’d need to buy. Add what you have to see what you can make.</p>}
      {shown.length === 0 ? (
        <EmptyState icon={<Heart className="size-6" strokeWidth={1.5} />} title={view === 'favourites' ? 'No favourites yet' : 'Nothing matches yet'} className="py-8">
          {view === 'favourites' ? 'Tap the heart on a recipe to keep it here.' : 'A few more pantry items and suggestions appear here.'}
        </EmptyState>
      ) : (
        shown.map((m) => <RecipeRow key={m.recipe.id} m={m} onClick={() => setOpen(m)} />)
      )}
      <RecipeSheet match={open} S={S} today={today} favourite={!!open && !!favs?.has(open.recipe.id)} onClose={() => setOpen(null)} />
    </>
  );
}

function reason(m: RecipeMatch): string {
  const expiring = m.usesExpiring.map((id) => INGREDIENT_BY_ID.get(id)?.name.toLowerCase()).filter(Boolean);
  const parts: string[] = [];
  if (m.canMake) parts.push('You have everything');
  else parts.push(`Missing ${m.missingCount}: ${m.lines.filter((l) => l.status === 'missing' || l.status === 'partial').map((l) => l.ingredient.name.toLowerCase()).join(', ')} · ≈ ${formatMoney(m.missingCents)}`);
  if (expiring.length) parts.push(`uses ${expiring.join(', ')} before it expires`);
  return parts.join(' · ');
}

function RecipeRow({ m, onClick }: { m: RecipeMatch; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="block w-full border-b border-line py-4 text-left last:border-b-0 hover:bg-sunken/30">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[0.9375rem] font-medium">{m.recipe.title}</span>
        <span className="flex shrink-0 items-center gap-1 type-caption font-normal text-muted">
          <Clock className="size-3.5" strokeWidth={1.75} aria-hidden="true" /> {m.recipe.minutes} min
        </span>
      </div>
      <p className={cn('mt-1 type-body-sm', m.canMake ? 'text-positive' : 'text-muted')}>{reason(m)}</p>
    </button>
  );
}

const STATUS_UI = {
  have: { icon: Check, cls: 'text-positive', text: 'Have' },
  partial: { icon: CircleDot, cls: 'text-attention', text: 'Not enough' },
  missing: { icon: Circle, cls: 'text-critical', text: 'Missing' },
  staple: { icon: CircleDashed, cls: 'text-faint', text: 'Pantry staple' },
  'optional-missing': { icon: Minus, cls: 'text-faint', text: 'Optional' },
} as const;

function RecipeSheet({ match, S, today, favourite, onClose }: { match: RecipeMatch | null; S: ShoppingData; today: string; favourite: boolean; onClose: () => void }) {
  const toast = useToast();
  const navigate = useNavigate();
  const settings = useSettings();
  const [cooking, setCooking] = useState<Deduction[] | null>(null);
  const [skip, setSkip] = useState<Set<number>>(new Set());
  const [addingMissing, setAddingMissing] = useState(false);
  if (!match) return <Sheet open={false} onClose={onClose} title="" children={null} />;
  const r = match.recipe;
  const missing = match.lines.filter((l) => l.status === 'missing' || l.status === 'partial');

  async function addMissing() {
    setAddingMissing(true);
    try {
      let list = S.lists.find((l) => l.status === 'active');
      if (!list) {
        const id = uuidv7();
        await submit('list.upsert', { id, name: 'For recipes', store_id: null, budget_cents: null, status: 'active' });
        list = { id, name: 'For recipes', store_id: null } as (typeof S.lists)[number];
      }
      const preferredStore = list.store_id ? S.storeById.get(list.store_id)?.name : null;

      // Look up best live prices from azlabs.ai in small batches (falls back to estimate if offline/unconfigured).
      const livePrices = new Map<string, number>();
      const BATCH = 4;
      for (let i = 0; i < missing.length; i += BATCH) {
        const slice = missing.slice(i, i + BATCH);
        await Promise.all(
          slice.map(async (l) => {
            try {
              const res = await compareGroceryItem(l.ingredient.name, settings.country);
              if (!res.configured) return;
              const offer = pickOfferForStore(res.offers, preferredStore);
              if (offer) livePrices.set(l.ingredient.id, offer.price_cents);
            } catch {
              // Offline or rate-limited: fall back to local estimate.
            }
          }),
        );
      }

      let added = 0;
      for (const l of missing) {
        let product = S.products.find((p) => ingredientOf(p) === l.ingredient.id);
        if (!product) {
          const pid = uuidv7();
          await submit('product.upsert', { id: pid, name: l.ingredient.name, brand: null, barcode: null, product_category: 'food', expense_category_id: 'groceries', unit: l.ingredient.pack.unit, pack_qty: l.ingredient.pack.qty, pack_unit: l.ingredient.pack.unit, external_source: null });
          await submit('product.ingredient', { id: pid, ingredient_id: l.ingredient.id });
          product = { id: pid, name: l.ingredient.name } as (typeof S.products)[number];
        }
        const alreadyOpen = S.items.find((x) => x.list_id === list!.id && x.status === 'open' && (x.product_id === product!.id || x.name.toLowerCase() === l.ingredient.name.toLowerCase()));
        if (alreadyOpen) continue;

        const priceCents = livePrices.get(l.ingredient.id) ?? (l.missingCents || null);
        await submit('list_item.upsert', {
          id: uuidv7(),
          list_id: list.id,
          product_id: product.id,
          name: product.name,
          quantity: l.ingredient.pack.qty,
          unit: l.ingredient.pack.unit,
          priority: 'need',
          status: 'open',
          expected_price_cents: priceCents,
          actual_price_cents: null,
          source: 'recipe',
        });
        added++;
      }
      const listId = list.id;
      toast({
        message: added > 0 ? `${added} missing ${added === 1 ? 'item' : 'items'} added to ${list.name}.` : `Everything missing is already on ${list.name}.`,
        action: { label: 'Open list', onAction: () => navigate(`/lists/${listId}`) },
      });
    } catch (err) {
      toast({ message: err instanceof OpRejected ? err.message : 'Couldn’t add to the list.', tone: 'critical' });
    } finally {
      setAddingMissing(false);
    }
  }

  async function confirmCooked() {
    try {
      for (const [k, d] of (cooking ?? []).entries()) {
        if (skip.has(k)) continue;
        await submit('inventory.consume', { product_id: d.product_id, reason: 'cook', date: today, allocations: d.allocations.map((a) => ({ movement_id: uuidv7(), ...a })) });
      }
      toast({ message: `Enjoy! Pantry updated for ${r.title}.` });
      setCooking(null);
      onClose();
    } catch (err) {
      toast({ message: err instanceof OpRejected ? err.message : 'Couldn’t update the pantry.', tone: 'critical' });
    }
  }

  return (
    <Sheet open onClose={() => { setCooking(null); onClose(); }} title={r.title} description={`${r.minutes} min · serves ${r.servings} · ${r.difficulty}`}>
      {cooking ? (
        <div className="flex flex-col gap-4 pt-3 pb-2">
          <p className="type-body-sm text-muted">This will take from your pantry (earliest use-by first). Untick anything you didn’t use.</p>
          {cooking.length === 0 && <p className="type-body-sm text-muted">Nothing tracked in your pantry is used.</p>}
          {cooking.map((d, k) => (
            <label key={`${d.product_id}-${k}`} className="flex items-center gap-3 border-b border-line py-2">
              <input type="checkbox" className="size-5 accent-[var(--gold)]" checked={!skip.has(k)} onChange={(e) => setSkip((s) => { const n = new Set(s); if (e.target.checked) n.delete(k); else n.add(k); return n; })} />
              <span className="flex-1 type-body-sm">{d.label}</span>
            </label>
          ))}
          <Button variant="primary" size="lg" full onClick={() => void confirmCooked()}>
            Update pantry
          </Button>
          <Button full onClick={() => setCooking(null)}>
            Back
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-6 pt-3 pb-2">
          <div className="flex items-center justify-between gap-3">
            <p className={cn('type-body-sm', match.canMake ? 'text-positive' : 'text-muted')}>{match.canMake ? 'You have everything you need.' : `Missing ${match.missingCount} · ≈ ${formatMoney(match.missingCents)} to buy (estimate)`}</p>
            <button
              type="button"
              aria-pressed={favourite}
              aria-label={favourite ? 'Remove from favourites' : 'Add to favourites'}
              onClick={() => void submit('recipe.favourite', { recipe_id: r.id, favourite: !favourite })}
              className="flex size-11 items-center justify-center rounded-full border border-line"
            >
              <Heart className={cn('size-5', favourite ? 'fill-[var(--critical)] text-critical' : 'text-muted')} strokeWidth={1.5} />
            </button>
          </div>
          <section aria-label="Ingredients">
            <h3 className="mb-2 type-overline text-muted">Ingredients</h3>
            {match.lines.map((l, i) => {
              const ui = STATUS_UI[l.status];
              const Icon = ui.icon;
              return (
                <div key={i} className="flex items-center gap-3 border-b border-line py-2.5 last:border-b-0">
                  <Icon className={cn('size-4.5 shrink-0', ui.cls)} strokeWidth={2} aria-hidden="true" />
                  <span className="flex-1 text-[0.9375rem]">
                    {l.ingredient.name}
                    {l.line.qty !== null && <span className="text-muted"> · {l.line.qty}{l.line.unit && l.line.unit !== 'each' ? ` ${l.line.unit}` : ''}</span>}
                  </span>
                  <span className={cn('type-caption', ui.cls)}>
                    {ui.text}
                    {l.missingCents ? <> · <Amount cents={l.missingCents} kind="forecast" size="sm" tone="muted" /></> : null}
                  </span>
                </div>
              );
            })}
          </section>
          {missing.length > 0 && (
            <Button variant="primary" full loading={addingMissing} onClick={() => void addMissing()}>
              I want to cook this · add {missing.length} missing to list
            </Button>
          )}
          <section aria-label="Method">
            <h3 className="mb-2 type-overline text-muted">Method</h3>
            <ol className="flex flex-col gap-3">
              {r.steps.map((s, i) => (
                <li key={i} className="flex gap-3">
                  <span className="font-display text-lg leading-6 text-gold-ink">{i + 1}</span>
                  <span className="type-body">{s}</span>
                </li>
              ))}
            </ol>
          </section>
          <Button
            variant="primary"
            size="lg"
            full
            onClick={() => {
              setSkip(new Set());
              setCooking(planCookDeductions(match, S.lots, S.productById));
            }}
          >
            I cooked this
          </Button>
        </div>
      )}
    </Sheet>
  );
}
