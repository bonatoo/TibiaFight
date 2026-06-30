'use client';

import { useCallback, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatNumber } from '@/lib/utils';
import type { CharacterRow, DepotRow, InventoryRow } from '@/lib/game/character-service';
import { getDisplayName } from '@/lib/game/item-rarity';
import { MAX_ACTIVE_LISTINGS, type MarketListingRow } from '@/lib/game/market-types';
import { ItemSprite } from '@/components/game/equipment-panel';
import { Handshake, Loader2, Store } from 'lucide-react';

/** Matches `items.type` values used for browse filter (see `listMarketListings`). */
const BROWSE_TYPES: { value: string; label: string }[] = [
  { value: '', label: 'All types' },
  { value: 'sword', label: 'Swords' },
  { value: 'axe', label: 'Axes' },
  { value: 'club', label: 'Clubs' },
  { value: 'distance', label: 'Distance' },
  { value: 'wand', label: 'Wands' },
  { value: 'rod', label: 'Rods' },
  { value: 'shield', label: 'Shields' },
  { value: 'armor', label: 'Armor (gear)' },
  { value: 'spellbook', label: 'Spellbooks' },
  { value: 'potion', label: 'Potions' },
  { value: 'rune', label: 'Runes' },
  { value: 'food', label: 'Food' },
];

export interface MarketInitialPayload {
  character: Pick<CharacterRow, 'id' | 'name' | 'gold'>;
  listings: MarketListingRow[];
  total: number;
  mine: MarketListingRow[];
  depot: DepotRow[];
  inventory: InventoryRow[];
  error?: string;
}

export function MarketClient({ initial }: { initial: MarketInitialPayload }) {
  const router = useRouter();
  const [character, setCharacter] = useState(initial.character);
  const [listings, setListings] = useState(initial.listings);
  const [total, setTotal] = useState(initial.total);
  const [mine, setMine] = useState(initial.mine);
  const [depot, setDepot] = useState(initial.depot);
  const [inventory, setInventory] = useState(initial.inventory);

  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [offset, setOffset] = useState(0);
  const pageSize = 40;

  const [sellOpen, setSellOpen] = useState(false);
  const [sellFrom, setSellFrom] = useState<'inventory' | 'depot'>('inventory');
  const [sellRowId, setSellRowId] = useState('');
  const [sellQty, setSellQty] = useState('1');
  const [sellPrice, setSellPrice] = useState('100');

  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(initial.error ?? null);

  const fetchList = useCallback(async (nextOffset: number, replace: boolean) => {
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (type) params.set('type', type);
    params.set('offset', String(nextOffset));
    params.set('limit', String(pageSize));
    const res = await fetch(`/api/market?${params}`, { cache: 'no-store' });
    const json = (await res.json().catch(() => null)) as (MarketInitialPayload & { error?: string }) | null;
    if (!res.ok || !json) {
      throw new Error(json?.error ?? 'Could not load market listings.');
    }
    if (replace) {
      setListings(json.listings);
      setTotal(json.total);
    } else {
      setListings((prev) => [...prev, ...json.listings]);
      setTotal(json.total);
    }
    setCharacter(json.character);
    setMine(json.mine);
    setDepot(json.depot);
    setInventory(json.inventory);
  }, [q, type, pageSize]);

  const applySearch = async () => {
    setBusy('search');
    setError(null);
    setOffset(0);
    try {
      await fetchList(0, true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const loadMore = async () => {
    const next = offset + pageSize;
    setBusy('more');
    try {
      await fetchList(next, false);
      setOffset(next);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const buy = async (listingId: string) => {
    setBusy(`buy-${listingId}`);
    setError(null);
    try {
      const res = await fetch('/api/market/buy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ listing_id: listingId }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError((json as { error?: string }).error ?? 'Could not buy.');
        return;
      }
      await fetchList(0, true);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const cancel = async (listingId: string) => {
    setBusy(`cancel-${listingId}`);
    setError(null);
    try {
      const res = await fetch('/api/market/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ listing_id: listingId }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError((json as { error?: string }).error ?? 'Could not cancel.');
        return;
      }
      await fetchList(0, true);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const listItem = async () => {
    if (!sellRowId) {
      setError('Pick a stack.');
      return;
    }
    const qty = Math.max(1, Math.min(100, parseInt(sellQty, 10) || 1));
    const price = Math.max(1, parseInt(sellPrice, 10) || 1);
    setBusy('list');
    setError(null);
    try {
      const res = await fetch('/api/market/list', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: sellFrom,
          row_id: sellRowId,
          quantity: qty,
          price_gold: price,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError((json as { error?: string }).error ?? 'Could not list.');
        return;
      }
      setSellOpen(false);
      await fetchList(0, true);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const backpack = useMemo(() => inventory.filter((r) => !r.equipped_slot), [inventory]);

  const sellOptions = useMemo(() => {
    const inv = backpack.map((r) => ({
      id: r.id,
      label: `${r.item ? getDisplayName(r.item, r.rarity) : 'Unknown item'} ×${r.quantity} (backpack)`,
      from: 'inventory' as const,
    }));
    const dep = depot.map((r) => ({
      id: r.id,
      label: `${r.item ? getDisplayName(r.item, r.rarity) : 'Unknown item'} ×${r.quantity} (depot)`,
      from: 'depot' as const,
    }));
    return [...inv, ...dep];
  }, [backpack, depot]);

  return (
    <div className="space-y-4">
      <div className="tibia-panel-inset rounded border border-stone-800/80 bg-black/60 p-4">
        <h1 className="flex items-center gap-2 font-pixel text-lg uppercase tracking-wider text-[var(--accent-strong)]">
          <Handshake className="h-5 w-5" />
          Market
        </h1>
        <p className="mt-2 text-[11px] leading-relaxed text-[var(--foreground)]/65">
          Classic buyout offers: items are held in escrow until sold. Purchases deliver to your depot. Fee: 0%. Max{' '}
          {MAX_ACTIVE_LISTINGS} offers per character.
        </p>
        <p className="mt-1 text-[10px] text-[var(--foreground)]/45">
          Your gold: {formatNumber(character.gold)} gp
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <div>
          <label className="text-[9px] uppercase text-[var(--foreground)]/45">Search</label>
          <input
            className="mt-0.5 block rounded border border-[var(--panel-border)] bg-black/60 px-2 py-1 text-xs"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Item name…"
          />
        </div>
        <div>
          <label className="text-[9px] uppercase text-[var(--foreground)]/45">Type</label>
          <select
            className="mt-0.5 block rounded border border-[var(--panel-border)] bg-black/60 px-2 py-1 text-xs"
            value={type}
            onChange={(e) => setType(e.target.value)}
          >
            {BROWSE_TYPES.map((t) => (
              <option key={t.label + t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
        <Button type="button" size="sm" disabled={busy !== null} onClick={() => void applySearch()}>
          {busy === 'search' ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Apply'}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setSellOpen(true)}>
          <Store className="mr-1 h-3.5 w-3.5" />
          Sell
        </Button>
      </div>

      {error && <p className="text-xs text-red-400">{error}</p>}

      {sellOpen && (
        <Card className="border-[var(--panel-border)]">
          <CardHeader className="py-2">
            <CardTitle className="text-sm">New offer</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-[10px] text-[var(--foreground)]/55">
              Escrow: items leave your backpack or depot until the offer sells or you cancel (items return to depot).
            </p>
            <div>
              <label className="text-[9px] uppercase text-[var(--foreground)]/45">Stack</label>
              <select
                className="mt-1 w-full rounded border border-[var(--panel-border)] bg-black/60 px-2 py-1 text-xs"
                value={`${sellFrom}:${sellRowId}`}
                onChange={(e) => {
                  const [f, id] = e.target.value.split(':');
                  setSellFrom(f === 'depot' ? 'depot' : 'inventory');
                  setSellRowId(id ?? '');
                }}
              >
                <option value="">— choose —</option>
                {sellOptions.map((o) => (
                  <option key={`${o.from}:${o.id}`} value={`${o.from}:${o.id}`}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex gap-2">
              <div>
                <label className="text-[9px] uppercase text-[var(--foreground)]/45">Qty</label>
                <input
                  className="mt-0.5 w-20 rounded border border-[var(--panel-border)] bg-black/60 px-2 py-1 text-xs"
                  value={sellQty}
                  onChange={(e) => setSellQty(e.target.value)}
                />
              </div>
              <div>
                <label className="text-[9px] uppercase text-[var(--foreground)]/45">Total price (gp)</label>
                <input
                  className="mt-0.5 w-28 rounded border border-[var(--panel-border)] bg-black/60 px-2 py-1 text-xs"
                  value={sellPrice}
                  onChange={(e) => setSellPrice(e.target.value)}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setSellOpen(false)}>
                Close
              </Button>
              <Button type="button" size="sm" disabled={busy !== null} onClick={() => void listItem()}>
                {busy === 'list' ? '…' : 'List for sale'}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <Card className="border-[var(--panel-border)]">
        <CardHeader className="py-3">
          <CardTitle className="text-sm">Offers</CardTitle>
          <p className="text-[10px] text-[var(--foreground)]/45">{total} listing(s) match</p>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[480px] border-collapse text-left text-[11px]">
            <thead>
              <tr className="border-b border-[var(--panel-border)] text-[9px] uppercase text-[var(--foreground)]/45">
                <th className="py-2 pr-2">Item</th>
                <th className="py-2 pr-2">Qty</th>
                <th className="py-2 pr-2">Total</th>
                <th className="py-2 pr-2">Seller</th>
                <th className="py-2"> </th>
              </tr>
            </thead>
            <tbody>
              {listings.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-4 text-[var(--foreground)]/50">
                    No offers. Try different filters.
                  </td>
                </tr>
              ) : (
                listings.map((row) => (
                  <tr key={row.id} className="border-b border-[var(--panel-border)]/40">
                    <td className="py-2 pr-2">
                      <span className="flex items-center gap-2">
                        {row.item ? <ItemSprite item={row.item} rarity={row.rarity} size="sm" /> : null}
                        <span>
                          <span className="font-semibold text-[var(--foreground)]/90">
                            {row.item ? getDisplayName(row.item, row.rarity) : 'Unknown item'}
                          </span>
                          <span className="text-[var(--foreground)]/40"> · {row.item?.type ?? 'unknown'}</span>
                        </span>
                      </span>
                    </td>
                    <td className="py-2 pr-2">{row.quantity}</td>
                    <td className="py-2 pr-2 text-amber-200/90">{formatNumber(row.price_gold)} gp</td>
                    <td className="py-2 pr-2">{row.seller_name}</td>
                    <td className="py-2 text-right">
                      {row.seller_id === character.id ? (
                        <span className="text-[var(--foreground)]/45">Yours</span>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          className="h-7 text-[10px]"
                          disabled={busy !== null || character.gold < row.price_gold}
                          onClick={() => void buy(row.id)}
                        >
                          {busy === `buy-${row.id}` ? '…' : 'Buy'}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          {listings.length < total && (
            <div className="mt-3 flex justify-center">
              <Button type="button" size="sm" variant="ghost" disabled={busy !== null} onClick={() => void loadMore()}>
                {busy === 'more' ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Load more'}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="border-[var(--panel-border)]">
        <CardHeader className="py-3">
          <CardTitle className="text-sm">My offers</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {mine.length === 0 ? (
            <p className="text-xs text-[var(--foreground)]/50">You have no active listings.</p>
          ) : (
            mine.map((row) => (
              <div
                key={row.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-[var(--panel-border)]/50 bg-black/30 px-2 py-2"
              >
                <div className="flex items-center gap-2">
                  {row.item ? <ItemSprite item={row.item} rarity={row.rarity} quantity={row.quantity} size="sm" /> : null}
                  <div>
                    <p className="text-xs font-semibold">
                      {row.item ? getDisplayName(row.item, row.rarity) : 'Unknown item'} × {row.quantity}
                    </p>
                    <p className="text-[10px] text-amber-200/80">{formatNumber(row.price_gold)} gp total</p>
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 text-[10px]"
                  disabled={busy !== null}
                  onClick={() => void cancel(row.id)}
                >
                  {busy === `cancel-${row.id}` ? '…' : 'Cancel'}
                </Button>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
