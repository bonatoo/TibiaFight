'use client';

/* eslint-disable @next/next/no-img-element */

import { useMemo, useState, useTransition, type DragEvent } from 'react';
import { useRouter } from 'next/navigation';
import type { DepotRow, InventoryRow, ItemRow } from '@/lib/game/character-service';
import { getDisplayName, type ItemRarityData, type RarityTier } from '@/lib/game/item-rarity';
import { cn } from '@/lib/utils';
import { ItemTooltip } from './item-tooltip';

const EQUIPMENT_SLOTS = [
  { id: 'amulet', label: 'Amulet', short: 'Amu', locked: false },
  { id: 'helmet', label: 'Helmet', short: 'Helm', locked: false },
  { id: 'backpack', label: 'Backpack', short: 'Bag', locked: true },
  { id: 'weapon', label: 'Right hand', short: 'R-Hand', locked: false },
  { id: 'armor', label: 'Armor', short: 'Armor', locked: false },
  { id: 'shield', label: 'Left hand', short: 'L-Hand', locked: false },
  { id: 'ring', label: 'Ring', short: 'Ring', locked: false },
  { id: 'legs', label: 'Legs', short: 'Legs', locked: false },
  { id: 'ammo', label: 'Ammo', short: 'Ammo', locked: false },
  { id: 'empty-left', label: '', short: '', locked: true },
  { id: 'boots', label: 'Boots', short: 'Boots', locked: false },
  { id: 'empty-right', label: '', short: '', locked: true },
] as const;

type EquipmentSlot = Exclude<(typeof EQUIPMENT_SLOTS)[number]['id'], 'backpack' | 'empty-left' | 'empty-right'>;
type DragPayload = { source: 'inventory' | 'depot'; rowId: string; slot: string };

const EQUIPMENT_SLOT_IDS = new Set<string>(
  EQUIPMENT_SLOTS.filter((slot) => !slot.locked).map((slot) => slot.id),
);

const SLOT_HELP: Record<EquipmentSlot, string> = {
  amulet: 'neck slot',
  helmet: 'head slot',
  weapon: 'right hand',
  armor: 'body slot',
  shield: 'left hand',
  ring: 'finger slot',
  legs: 'leg slot',
  ammo: 'ammo slot',
  boots: 'feet slot',
};

interface EquipmentPanelProps {
  inventory: InventoryRow[];
  depot?: DepotRow[];
  showSources?: boolean;
  onChanged?: () => Promise<void> | void;
}

export function EquipmentPanel({
  inventory,
  depot = [],
  showSources = true,
  onChanged,
}: EquipmentPanelProps) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [isRefreshing, startTransition] = useTransition();

  const equippedBySlot = useMemo(() => {
    const bySlot: Partial<Record<EquipmentSlot, InventoryRow>> = {};
    for (const row of inventory) {
      if (isEquipmentSlot(row.equipped_slot)) bySlot[row.equipped_slot] = row;
    }
    return bySlot;
  }, [inventory]);

  const backpackRows = useMemo(
    () => inventory.filter((row) => !row.equipped_slot),
    [inventory],
  );

  const equipmentDepotRows = useMemo(
    () => depot.filter((row) => equipmentSlotForItem(row.item.slot)),
    [depot],
  );

  async function finishChange() {
    await onChanged?.();
    startTransition(() => router.refresh());
  }

  async function postEquipment(body: Record<string, unknown>, key: string) {
    setBusy(key);
    setError(null);
    try {
      const res = await fetch('/api/equipment', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? 'Equipment change failed.');
        return;
      }
      await finishChange();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  function equipInventory(row: InventoryRow, targetSlot = equipmentSlotForItem(row.item.slot) ?? row.item.slot) {
    if (!canEquipTo(row.item, targetSlot)) return;
    void postEquipment(
      {
        action: 'equip',
        source: 'inventory',
        inventory_id: row.id,
        target_slot: targetSlot,
      },
      `inventory:${row.id}`,
    );
  }

  function equipDepot(row: DepotRow, targetSlot = equipmentSlotForItem(row.item.slot) ?? row.item.slot) {
    if (!canEquipTo(row.item, targetSlot)) return;
    void postEquipment(
      {
        action: 'equip',
        source: 'depot',
        depot_row_id: row.id,
        target_slot: targetSlot,
      },
      `depot:${row.id}`,
    );
  }

  function unequip(row: InventoryRow) {
    void postEquipment(
      {
        action: 'unequip',
        inventory_id: row.id,
      },
      `unequip:${row.id}`,
    );
  }

  function canEquipTo(item: ItemRow, targetSlot: string) {
    const itemSlot = equipmentSlotForItem(item.slot);
    const targetEquipmentSlot = equipmentSlotForItem(targetSlot);
    if (!itemSlot) {
      setError(`${item.name} cannot be equipped.`);
      return false;
    }
    if (itemSlot !== targetEquipmentSlot) {
      setError(`${item.name} belongs in the ${SLOT_HELP[itemSlot]} only.`);
      return false;
    }
    return true;
  }

  function onDropSlot(slotId: string, event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (!isEquipmentSlot(slotId)) return;
    const payload = parseDragPayload(event.dataTransfer.getData('application/json'));
    if (!payload) return;
    if (payload.source === 'inventory') {
      const row = inventory.find((item) => item.id === payload.rowId);
      if (row) equipInventory(row, slotId);
      return;
    }
    const row = depot.find((item) => item.id === payload.rowId);
    if (row) equipDepot(row, slotId);
  }

  return (
    <div className="space-y-3">
      <div className="rounded-sm border border-[#5f5f5f] bg-[#1d1d1d] p-2 shadow-[inset_0_0_0_1px_#111,0_10px_26px_rgba(0,0,0,0.45)]">
        <div className="grid grid-cols-3 gap-1.5">
          {EQUIPMENT_SLOTS.map((slot) => {
            const equipped = isEquipmentSlot(slot.id) ? equippedBySlot[slot.id] : undefined;
            return (
              <div
                key={slot.id}
                onDragOver={(event) => {
                  if (!slot.locked) event.preventDefault();
                }}
                onDrop={(event) => onDropSlot(slot.id, event)}
                className={cn(
                  'relative flex h-16 items-center justify-center border bg-[linear-gradient(135deg,#2b2b2b,#151515)]',
                  'border-[#4b4b4b] shadow-[inset_1px_1px_0_#383838,inset_-1px_-1px_0_#080808]',
                  !slot.locked && 'hover:border-[#9c8f72]',
                  slot.locked && 'opacity-60',
                )}
                title={slot.label}
              >
                {equipped ? (
                  <button
                    type="button"
                    disabled={busy !== null || isRefreshing}
                    onClick={() => unequip(equipped)}
                    className="group flex h-full w-full items-center justify-center"
                    aria-label={`Unequip ${equipped.item.name}`}
                  >
                    <ItemSprite item={equipped.item} rarity={equipped.rarity} quantity={equipped.quantity} size="lg" />
                    <span className="absolute bottom-0.5 left-1 right-1 truncate bg-black/65 px-1 text-center text-[8px] text-white opacity-0 group-hover:opacity-100">
                      unequip
                    </span>
                  </button>
                ) : (
                  <div className="flex h-full w-full items-center justify-center">
                    <span className="select-none text-[8px] uppercase tracking-wide text-[#9b9b9b]">
                      {slot.short}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <p className="text-[10px] leading-relaxed text-[var(--foreground)]/55">
        Drag gear onto a slot, click gear below to auto-equip it, or click an equipped sprite to return it to the backpack.
      </p>
      {error && <p className="text-xs text-red-400">{error}</p>}

      {showSources && (
        <div className="grid gap-3 lg:grid-cols-2">
          <EquipmentSource
            title="Backpack"
            empty="No loose equipment in your backpack."
            rows={backpackRows}
            busy={busy}
            onEquip={(row) => equipInventory(row as InventoryRow)}
          />
          <EquipmentSource
            title="Depot"
            empty="No equipment in your depot."
            rows={equipmentDepotRows}
            busy={busy}
            onEquip={(row) => equipDepot(row as DepotRow)}
          />
        </div>
      )}
    </div>
  );
}

function EquipmentSource({
  title,
  empty,
  rows,
  busy,
  onEquip,
}: {
  title: string;
  empty: string;
  rows: Array<InventoryRow | DepotRow>;
  busy: string | null;
  onEquip: (row: InventoryRow | DepotRow) => void;
}) {
  return (
    <div className="rounded border border-[var(--panel-border)]/70 bg-black/25 p-2">
      <h3 className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-[var(--accent-strong)]">
        {title}
      </h3>
      {rows.length === 0 ? (
        <p className="text-[10px] text-[var(--foreground)]/45">{empty}</p>
      ) : (
        <div className="grid grid-cols-2 gap-1.5">
          {rows.map((row) => {
            const itemSlot = equipmentSlotForItem(row.item.slot);
            return (
              <button
                key={row.id}
                type="button"
                draggable={!!itemSlot}
                disabled={busy !== null || !itemSlot}
                onClick={() => onEquip(row)}
                onDragStart={(event) => {
                  const payload: DragPayload = {
                    source: isInventoryRow(row) ? 'inventory' : 'depot',
                    rowId: row.id,
                    slot: itemSlot ?? row.item.slot,
                  };
                  event.dataTransfer.setData('application/json', JSON.stringify(payload));
                }}
                className="flex items-center gap-2 rounded border border-[var(--panel-border)]/55 bg-black/35 p-1.5 text-left text-[10px] transition hover:border-[var(--accent)]/70 hover:bg-black/55 disabled:opacity-45"
                aria-label={`Equip ${row.item.name}`}
              >
                <ItemSprite item={row.item} rarity={row.rarity} quantity={row.quantity} />
                <span className="min-w-0">
                  <span className={cn('block truncate text-[var(--foreground)]/90', rarityTextClass(row.rarity))}>
                    {getDisplayName(row.item, row.rarity)}
                  </span>
                  <span className="block uppercase text-[var(--foreground)]/45">
                    {slotLabel(row.item.slot)}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function ItemSprite({
  item,
  rarity,
  quantity,
  size = 'md',
  className,
}: {
  item: Pick<ItemRow, 'name' | 'slot' | 'type' | 'id' | 'sprite_key'> &
    Partial<Pick<ItemRow, 'description' | 'atk' | 'def' | 'arm' | 'range' | 'level_req' | 'vocation_req' | 'price'>>;
  rarity?: ItemRarityData | null;
  quantity?: number;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const [missing, setMissing] = useState(false);
  const spriteKey = item.sprite_key || item.id;
  const src = `/items/${spriteKey}.png`;
  const displayName = getDisplayName(item, rarity);
  const initials = useMemo(() => displayName.split(/\s+/).map((part) => part[0]).join('').slice(0, 3), [displayName]);

  return (
    <ItemTooltip item={item} rarity={rarity} quantity={quantity}>
      <span
        className={cn(
          'relative inline-flex shrink-0 items-center justify-center rounded-sm border border-black/35 bg-black/25',
          raritySpriteClass(rarity),
          size === 'sm' && 'h-8 w-8',
          size === 'md' && 'h-10 w-10',
          size === 'lg' && 'h-12 w-12',
          className,
        )}
        aria-label={missing ? `${displayName} (missing /public${src})` : displayName}
      >
        {missing ? (
          <span className="flex h-full w-full items-center justify-center p-1 text-center text-[8px] font-bold uppercase leading-none text-[var(--foreground)]/65">
            {initials || '?'}
          </span>
        ) : (
          <img
            src={src}
            alt={item.name}
            className="pixel-sprite h-full w-full object-contain p-0.5"
            draggable={false}
            onError={() => setMissing(true)}
          />
        )}
        {quantity && quantity > 1 ? (
          <span className="absolute bottom-0 right-0 rounded-sm bg-black/80 px-0.5 text-[9px] font-bold leading-none text-white">
            {quantity}
          </span>
        ) : null}
      </span>
    </ItemTooltip>
  );
}

function isEquipmentSlot(slot: string | null | undefined): slot is EquipmentSlot {
  return !!slot && EQUIPMENT_SLOT_IDS.has(slot);
}

function equipmentSlotForItem(slot: string | null | undefined): EquipmentSlot | null {
  if (slot === 'head') return 'helmet';
  return isEquipmentSlot(slot) ? slot : null;
}

function isInventoryRow(row: InventoryRow | DepotRow): row is InventoryRow {
  return 'equipped_slot' in row;
}

function slotLabel(slot: string) {
  const equipmentSlot = equipmentSlotForItem(slot);
  if (equipmentSlot) return SLOT_HELP[equipmentSlot];
  if (slot === 'none') return 'backpack item';
  return slot;
}

const RARITY_SPRITE_CLASSES: Record<RarityTier, string> = {
  common: 'border-stone-300/50 bg-stone-900/30',
  rare: 'border-sky-300/70 bg-sky-950/30 shadow-[0_0_10px_rgba(56,189,248,0.22)]',
  epic: 'border-violet-300/75 bg-violet-950/30 shadow-[0_0_12px_rgba(167,139,250,0.28)]',
  legendary: 'border-amber-300/80 bg-amber-950/35 shadow-[0_0_14px_rgba(251,191,36,0.33)]',
  mythical: 'border-fuchsia-300/85 bg-fuchsia-950/35 shadow-[0_0_16px_rgba(217,70,239,0.36)]',
  world_ending: 'border-red-300/90 bg-red-950/40 shadow-[0_0_18px_rgba(248,113,113,0.45)]',
};

const RARITY_TEXT_CLASSES: Record<RarityTier, string> = {
  common: 'text-stone-100',
  rare: 'text-sky-200',
  epic: 'text-violet-200',
  legendary: 'text-amber-200',
  mythical: 'text-fuchsia-200',
  world_ending: 'text-red-200',
};

function raritySpriteClass(rarity: ItemRarityData | null | undefined): string | undefined {
  return rarity ? RARITY_SPRITE_CLASSES[rarity.tier] : undefined;
}

function rarityTextClass(rarity: ItemRarityData | null | undefined): string | undefined {
  return rarity ? RARITY_TEXT_CLASSES[rarity.tier] : undefined;
}

function parseDragPayload(value: string): DragPayload | null {
  try {
    const payload = JSON.parse(value) as Partial<DragPayload>;
    if (
      (payload.source === 'inventory' || payload.source === 'depot') &&
      typeof payload.rowId === 'string' &&
      typeof payload.slot === 'string'
    ) {
      return payload as DragPayload;
    }
  } catch {
    return null;
  }
  return null;
}
