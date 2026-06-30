'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type {
  CharacterRow,
  InventoryRow,
  ItemRow,
} from '@/lib/game/character-service';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { cn, formatNumber } from '@/lib/utils';
import { getDisplayName } from '@/lib/game/item-rarity';
import { ItemSprite } from '@/components/game/equipment-panel';
import { Coins, ShieldCheck, Swords } from 'lucide-react';
import { canSellAtShop, type ShopCategory } from './shop-categories';
import { npcShopSellPricePerUnit } from '@/lib/game/shop-pricing';

interface Props {
  character: CharacterRow;
  items: ItemRow[];
  inventory: InventoryRow[];
  category: ShopCategory;
}

const SLOT_LABELS: Record<string, string> = {
  weapon: 'Weapon',
  shield: 'Shield',
  head: 'Helmet',
  helmet: 'Helmet',
  armor: 'Armor',
  legs: 'Legs',
  boots: 'Boots',
  amulet: 'Amulet',
  ring: 'Ring',
  none: 'Consumable',
};

const CATEGORY_HEADERS: Record<ShopCategory, { title: string; trader: string }> = {
  equipment: { title: 'Equipment Shop', trader: 'Blacksmith Garan' },
  magic: { title: 'Magic Shop', trader: 'Apothecary Lirael' },
  food: { title: 'Food Shop', trader: 'Innkeeper Maro' },
};

/**
 * Generic shop body. The page-level wrapper picks the items and the
 * category; this component handles the filter row, purchase flow, and
 * inventory side panel.
 *
 * Sub-shop filter chips:
 *   - equipment: per body slot (weapon, shield, helmet/head, armor, legs, boots).
 *   - magic:     potions vs runes.
 *   - food:      single bucket (no chips).
 */
export function ShopClient({ character, items, inventory, category }: Props) {
  const router = useRouter();
  const [filter, setFilter] = useState<string>('all');
  const [shopMode, setShopMode] = useState<'buy' | 'sell'>('buy');
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [sellSuccess, setSellSuccess] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  function showSellToast(message: string) {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setSellSuccess(message);
    toastTimerRef.current = setTimeout(() => setSellSuccess(null), 3500);
  }

  function vocationAllowed(item: ItemRow) {
    if (!item.vocation_req) return true;
    return item.vocation_req.split(',').includes(character.vocation);
  }

  async function buy(itemId: string) {
    setError(null);
    const res = await fetch('/api/shop/buy', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ item_id: itemId }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error ?? 'Purchase failed.');
      return;
    }
    startTransition(() => router.refresh());
  }

  async function equip(invId: string) {
    setError(null);
    const res = await fetch('/api/equipment', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ inventory_id: invId, action: 'equip' }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error ?? 'Equip failed.');
      return;
    }
    startTransition(() => router.refresh());
  }

  async function unequip(invId: string) {
    setError(null);
    const res = await fetch('/api/equipment', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ inventory_id: invId, action: 'unequip' }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error ?? 'Unequip failed.');
      return;
    }
    startTransition(() => router.refresh());
  }

  async function sell(invId: string, qty: number) {
    setError(null);
    setSellSuccess(null);
    const res = await fetch('/api/shop/sell', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ inventory_id: invId, quantity: qty, shop_category: category }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error ?? 'Sale failed.');
      return;
    }
    const gained = typeof json.gold_gained === 'number' ? json.gold_gained : 0;
    showSellToast(`Sold for ${formatNumber(gained)} gp`);
    startTransition(() => router.refresh());
  }

  const filterChips = filterChipsFor(category);
  const filtered = items
    .filter((i) => matchesFilter(i, filter, category))
    .filter(vocationAllowed);

  const header = CATEGORY_HEADERS[category];

  const sellableInventory = inventory.filter(
    (inv) => !inv.equipped_slot && canSellAtShop(inv.item, category),
  );
  const filteredSell = sellableInventory.filter((inv) =>
    matchesFilter(inv.item, filter, category),
  );

  return (
    <div className="relative grid grid-cols-1 gap-4 lg:grid-cols-3">
      {sellSuccess ? (
        <output
          className="fixed top-20 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-emerald-500/50 bg-stone-950/95 px-4 py-2 text-center text-xs font-semibold text-emerald-200 shadow-lg shadow-emerald-950/40 md:left-[calc(50%-6rem)]"
          aria-live="polite"
        >
          {sellSuccess}
        </output>
      ) : null}
      <Card className="lg:col-span-2">
        <CardHeader>
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <CardTitle>
                {header.title}
                <span className="ml-2 text-xs font-normal text-[var(--foreground)]/60">
                  — {header.trader}
                </span>
              </CardTitle>
              <span className="flex items-center gap-1 text-sm text-[var(--accent-strong)]">
                <Coins className="h-4 w-4" /> {formatNumber(character.gold)} gp
              </span>
            </div>
            <div className="flex flex-wrap gap-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setShopMode('buy');
                  setSellSuccess(null);
                }}
                className={cn(
                  'rounded-md border border-[var(--panel-border)] px-3 py-1 uppercase tracking-wide transition',
                  shopMode === 'buy'
                    ? 'bg-[var(--accent)] text-[var(--background)]'
                    : 'text-[var(--foreground)]/70 hover:bg-[var(--panel-border)]/40',
                )}
              >
                Buy
              </button>
              <button
                type="button"
                onClick={() => {
                  setShopMode('sell');
                  setSellSuccess(null);
                }}
                className={cn(
                  'rounded-md border border-[var(--panel-border)] px-3 py-1 uppercase tracking-wide transition',
                  shopMode === 'sell'
                    ? 'bg-[var(--accent)] text-[var(--background)]'
                    : 'text-[var(--foreground)]/70 hover:bg-[var(--panel-border)]/40',
                )}
              >
                Sell
              </button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {filterChips.length > 1 && (
            <div className="mb-3 flex flex-wrap gap-1 text-xs">
              {filterChips.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setFilter(s)}
                  className={cn(
                    'rounded-md border border-[var(--panel-border)] px-3 py-1 uppercase tracking-wide transition',
                    filter === s
                      ? 'bg-[var(--accent)] text-[var(--background)]'
                      : 'text-[var(--foreground)]/70 hover:bg-[var(--panel-border)]/40',
                  )}
                >
                  {filterLabel(s)}
                </button>
              ))}
            </div>
          )}
          {error && <p className="mb-2 text-xs text-red-300">{error}</p>}
          {shopMode === 'buy' ? (
            filtered.length === 0 ? (
              <p className="text-xs text-[var(--foreground)]/60">
                Nothing in stock for your character right now.
              </p>
            ) : (
              <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {filtered.map((item) => {
                  const canAfford = character.gold >= item.price;
                  const meetsLevel = character.level >= item.level_req;
                  const ok = canAfford && meetsLevel;
                  return (
                    <li key={item.id} className="tibia-panel-inset flex flex-col gap-1 p-2 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <ItemSprite item={item} size="sm" />
                          <span className="font-semibold text-[var(--accent-strong)]">{item.name}</span>
                        </div>
                        <span className="shrink-0 text-[var(--accent)]">{item.price} gp</span>
                      </div>
                      <p className="text-[var(--foreground)]/60">{item.description}</p>
                      <div className="flex flex-wrap gap-2 text-[10px] uppercase text-[var(--foreground)]/50">
                        {item.atk > 0 && (
                          <span className="flex items-center gap-1">
                            <Swords className="h-3 w-3" />
                            atk {item.atk}
                          </span>
                        )}
                        {item.def > 0 && (
                          <span className="flex items-center gap-1">
                            <ShieldCheck className="h-3 w-3" />
                            def {item.def}
                          </span>
                        )}
                        {item.arm > 0 && <span>arm {item.arm}</span>}
                        {item.level_req > 1 && <span>lvl {item.level_req}+</span>}
                        {item.vocation_req && <span>{item.vocation_req}</span>}
                      </div>
                      <Button
                        size="sm"
                        disabled={!ok || pending}
                        onClick={() => buy(item.id)}
                        className="mt-1"
                      >
                        {!meetsLevel
                          ? `Requires lvl ${item.level_req}`
                          : !canAfford
                            ? 'Not enough gold'
                            : 'Buy'}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )
          ) : filteredSell.length === 0 ? (
            <p className="text-xs text-[var(--foreground)]/60">
              Nothing to sell from your backpack for this shop. Items must be unequipped. Use the depot to
              move items into your backpack first.
            </p>
          ) : (
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {filteredSell.map((inv) => (
                <SellItemRow
                  key={inv.id}
                  inv={inv}
                  pending={pending}
                  onSell={(invId, qty) => sell(invId, qty)}
                />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Backpack</CardTitle>
        </CardHeader>
        <CardContent>
          {inventory.length === 0 && (
            <p className="text-xs text-[var(--foreground)]/60">Your backpack is empty.</p>
          )}
          <ul className="space-y-1">
            {inventory.map((inv) => (
              <li
                key={inv.id}
                className="tibia-panel-inset flex items-center justify-between gap-2 p-2 text-xs"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <ItemSprite item={inv.item} rarity={inv.rarity} quantity={inv.quantity} size="sm" />
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate font-semibold text-[var(--accent-strong)]">
                      {getDisplayName(inv.item, inv.rarity)} {inv.quantity > 1 ? `x${inv.quantity}` : ''}
                    </span>
                    <span className="text-[10px] uppercase text-[var(--foreground)]/50">
                      {inv.equipped_slot
                        ? `equipped: ${inv.equipped_slot}`
                        : SLOT_LABELS[inv.item.slot] ?? inv.item.slot}
                    </span>
                  </div>
                </div>
                {inv.item.slot !== 'none' &&
                  (inv.equipped_slot ? (
                    <Button size="sm" variant="ghost" onClick={() => unequip(inv.id)} disabled={pending}>
                      Unequip
                    </Button>
                  ) : (
                    <Button size="sm" onClick={() => equip(inv.id)} disabled={pending}>
                      Equip
                    </Button>
                  ))}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}

function clampSellAmount(raw: string, max: number): number {
  const n = parseInt(raw.replace(/[^\d]/g, ''), 10);
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(max, n));
}

interface SellItemRowProps {
  inv: InventoryRow;
  pending: boolean;
  onSell: (inventoryId: string, quantity: number) => void;
}

function SellItemRow({ inv, pending, onSell }: SellItemRowProps) {
  const max = inv.quantity;
  const unit = npcShopSellPricePerUnit(inv.item);
  const canSell = unit > 0;
  const [amountStr, setAmountStr] = useState('1');

  useEffect(() => {
    // Clamp sell amount when backpack stack shrinks (e.g. after a sale).
    // eslint-disable-next-line react-hooks/set-state-in-effect -- derived reset when `max` changes
    setAmountStr((prev) => {
      const n = parseInt(prev, 10);
      if (!Number.isFinite(n) || n < 1) return String(Math.min(max, 1));
      return String(Math.min(max, n));
    });
  }, [max]);

  const parsed = clampSellAmount(amountStr, max);
  const totalGp = canSell ? unit * parsed : 0;

  return (
    <li className="tibia-panel-inset flex flex-col gap-2 p-2 text-xs">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <ItemSprite item={inv.item} rarity={inv.rarity} quantity={max} size="sm" />
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="font-semibold text-[var(--accent-strong)]">
              {getDisplayName(inv.item, inv.rarity)}
            </span>
            <span className="text-[10px] uppercase tracking-wide text-[var(--foreground)]/55">
              In backpack: <strong className="text-[var(--foreground)]/80">{max}</strong>
            </span>
          </div>
        </div>
        <span className="shrink-0 text-[var(--accent)]">{canSell ? `${unit} gp / ea` : '—'}</span>
      </div>
      <p className="text-[var(--foreground)]/60">{inv.item.description}</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-[10px] uppercase tracking-wide text-[var(--foreground)]/50">Amount to sell</span>
          <div className="flex items-center gap-1">
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={max}
              disabled={!canSell || pending}
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
              onBlur={() => setAmountStr(String(clampSellAmount(amountStr, max)))}
              className="h-8 w-20 rounded-md border border-[var(--panel-border)] bg-[var(--background)]/80 px-2 text-[var(--foreground)] tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-strong)] disabled:opacity-50"
            />
            <span className="text-[var(--foreground)]/50">/ {max}</span>
            <button
              type="button"
              disabled={!canSell || pending}
              onClick={() => setAmountStr(String(max))}
              className="rounded border border-[var(--panel-border)] px-2 py-1 text-[10px] uppercase tracking-wide text-[var(--foreground)]/70 transition hover:bg-[var(--panel-border)]/40 disabled:opacity-50"
            >
              Max
            </button>
          </div>
        </label>
      </div>
      {canSell ? (
        <p className="text-[10px] text-[var(--foreground)]/55">
          Total: <span className="font-semibold text-[var(--accent-strong)]">{totalGp} gp</span>
        </p>
      ) : null}
      <Button
        size="sm"
        disabled={!canSell || pending}
        onClick={() => onSell(inv.id, clampSellAmount(amountStr, max))}
        className="mt-0"
      >
        {canSell ? `Sell ${clampSellAmount(amountStr, max)}` : 'Cannot sell'}
      </Button>
    </li>
  );
}

function filterChipsFor(category: ShopCategory): string[] {
  if (category === 'equipment') {
    return ['all', 'weapon', 'shield', 'helmet', 'armor', 'legs', 'boots'];
  }
  if (category === 'magic') return ['all', 'potion', 'rune'];
  return ['all'];
}

function matchesFilter(item: ItemRow, filter: string, category: ShopCategory): boolean {
  if (filter === 'all') return true;
  if (category === 'equipment') return slotFilterKey(item.slot) === filter;
  if (category === 'magic') return item.type === filter;
  return true;
}

function slotFilterKey(slot: string): string {
  return slot === 'head' ? 'helmet' : slot;
}

function filterLabel(filter: string): string {
  if (filter === 'all') return 'All';
  if (filter === 'potion') return 'Potions';
  if (filter === 'rune') return 'Runes';
  return SLOT_LABELS[filter] ?? filter;
}
