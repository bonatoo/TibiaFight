'use client';

import { useCallback, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { cn, formatNumber } from '@/lib/utils';
import type { CharacterRow, DepotRow, InventoryRow } from '@/lib/game/character-service';
import { getDisplayName } from '@/lib/game/item-rarity';
import { EquipmentPanel, ItemSprite } from '@/components/game/equipment-panel';
import { Warehouse } from 'lucide-react';
import { DEPOT_TAB_ORDER, depotTabMatches, type DepotTabId } from './depot-tabs';

interface DepotPayload {
  character: Pick<CharacterRow, 'id' | 'name' | 'gold'>;
  depot: DepotRow[];
  inventory: InventoryRow[];
  depotRowCount: number;
  depotMaxRows: number;
}

export function DepotClient({ initial }: { initial: DepotPayload }) {
  const router = useRouter();
  const [data, setData] = useState(initial);
  const [tab, setTab] = useState<DepotTabId>('all');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [qtyMap, setQtyMap] = useState<Record<string, string>>({});

  const refresh = useCallback(async () => {
    const res = await fetch('/api/depot', { cache: 'no-store' });
    const json = (await res.json()) as DepotPayload & { error?: string };
    if (res.ok) setData(json as DepotPayload);
  }, []);

  const backpackRows = useMemo(
    () => data.inventory.filter((r) => !r.equipped_slot),
    [data.inventory],
  );

  const depotFiltered = useMemo(
    () => data.depot.filter((r) => depotTabMatches(tab, r.item)),
    [data.depot, tab],
  );

  const backpackFiltered = useMemo(
    () => backpackRows.filter((r) => depotTabMatches(tab, r.item)),
    [backpackRows, tab],
  );

  const move = async (
    direction: 'to_depot' | 'to_inventory',
    payload: { inventory_row_id?: string; depot_row_id?: string; quantity: number },
  ) => {
    const key = `${direction}-${payload.inventory_row_id ?? payload.depot_row_id}`;
    setBusy(key);
    setError(null);
    try {
      const res = await fetch('/api/depot/move', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ direction, ...payload }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError((json as { error?: string }).error ?? 'Move failed.');
        return;
      }
      await refresh();
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="tibia-panel-inset rounded border border-stone-800/80 bg-black/60 p-4">
        <h1 className="flex items-center gap-2 font-pixel text-lg uppercase tracking-wider text-[var(--accent-strong)]">
          <Warehouse className="h-5 w-5" />
          Depot
        </h1>
        <p className="mt-2 text-[11px] leading-relaxed text-[var(--foreground)]/65">
          Safe storage: hunt and arena use only your backpack. Move stackables and gear here —
          they stay protected while you hunt.
        </p>
        <p className="mt-1 text-[10px] text-[var(--foreground)]/45">
          Gold: {formatNumber(data.character.gold)} gp · Depot slots:{' '}
          <span className="tabular-nums text-[var(--accent-strong)]">
            {data.depotRowCount} / {data.depotMaxRows}
          </span>
        </p>
      </div>

      <div className="flex flex-wrap gap-1">
        {DEPOT_TAB_ORDER.map(({ id, label }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={cn(
                'rounded px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide',
                active
                  ? 'bg-[var(--accent)] text-[var(--background)]'
                  : 'border border-[var(--panel-border)]/60 text-[var(--foreground)]/75 hover:bg-[var(--panel-border)]/25',
              )}
            >
              {label}
            </button>
          );
        })}
      </div>

      {error && <p className="text-xs text-red-400">{error}</p>}

      <Card className="border-[var(--panel-border)]">
        <CardHeader className="py-3">
          <CardTitle className="text-sm">Equipment</CardTitle>
        </CardHeader>
        <CardContent>
          <EquipmentPanel inventory={data.inventory} depot={data.depot} onChanged={refresh} />
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="border-[var(--panel-border)]">
          <CardHeader className="py-3">
            <CardTitle className="text-sm">Backpack</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {backpackFiltered.length === 0 ? (
              <p className="text-xs text-[var(--foreground)]/50">Nothing here for this filter.</p>
            ) : (
              backpackFiltered.map((row) => {
                const qKey = `inv:${row.id}`;
                const raw = qtyMap[qKey] ?? String(Math.min(row.quantity, 100));
                const qty = Math.min(100, Math.max(1, parseInt(raw, 10) || 1));
                return (
                  <div
                    key={row.id}
                    className="flex flex-col gap-2 rounded border border-[var(--panel-border)]/50 bg-black/40 p-2 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex items-center gap-2">
                      <ItemSprite item={row.item} rarity={row.rarity} quantity={row.quantity} size="sm" />
                      <div>
                      <p className="text-xs font-semibold text-[var(--foreground)]/90">{getDisplayName(row.item, row.rarity)}</p>
                      <p className="text-[10px] text-[var(--foreground)]/45">
                        Qty {row.quantity} · {row.item.type}
                      </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        className="w-16 rounded border border-[var(--panel-border)] bg-black/60 px-2 py-1 text-[11px]"
                        value={raw}
                        onChange={(e) => setQtyMap((m) => ({ ...m, [qKey]: e.target.value }))}
                      />
                      <Button
                        size="sm"
                        type="button"
                        disabled={busy !== null}
                        onClick={() => void move('to_depot', { inventory_row_id: row.id, quantity: qty })}
                      >
                        {busy === `to_depot-${row.id}` ? '…' : 'To depot'}
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        <Card className="border-[var(--panel-border)]">
          <CardHeader className="py-3">
            <CardTitle className="text-sm">
              Depot
              <span className="mt-0.5 block text-[10px] font-normal tabular-nums text-[var(--foreground)]/50">
                Slots {data.depotRowCount} / {data.depotMaxRows}
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {depotFiltered.length === 0 ? (
              <p className="text-xs text-[var(--foreground)]/50">Depot is empty for this filter.</p>
            ) : (
              depotFiltered.map((row) => {
                const qKey = `dep:${row.id}`;
                const raw = qtyMap[qKey] ?? String(Math.min(row.quantity, 100));
                const qty = Math.min(100, Math.max(1, parseInt(raw, 10) || 1));
                return (
                  <div
                    key={row.id}
                    className="flex flex-col gap-2 rounded border border-[var(--panel-border)]/50 bg-black/40 p-2 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex items-center gap-2">
                      <ItemSprite item={row.item} rarity={row.rarity} quantity={row.quantity} size="sm" />
                      <div>
                      <p className="text-xs font-semibold text-[var(--foreground)]/90">{getDisplayName(row.item, row.rarity)}</p>
                      <p className="text-[10px] text-[var(--foreground)]/45">
                        Qty {row.quantity} · {row.item.type}
                      </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        className="w-16 rounded border border-[var(--panel-border)] bg-black/60 px-2 py-1 text-[11px]"
                        value={raw}
                        onChange={(e) => setQtyMap((m) => ({ ...m, [qKey]: e.target.value }))}
                      />
                      <Button
                        size="sm"
                        type="button"
                        variant="ghost"
                        disabled={busy !== null}
                        onClick={() => void move('to_inventory', { depot_row_id: row.id, quantity: qty })}
                      >
                        {busy === `to_inventory-${row.id}` ? '…' : 'To backpack'}
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
