'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { ItemRow } from '@/lib/game/character-service';
import {
  getEffectiveItem,
  getRarityLabel,
  rarityAttributeValue,
  type ItemRarityData,
  type RarityTier,
} from '@/lib/game/item-rarity';
import { cn } from '@/lib/utils';

type TooltipItem = Partial<Pick<ItemRow, 'id'>> &
  Pick<ItemRow, 'name' | 'slot' | 'type'> &
  Partial<Pick<ItemRow, 'description' | 'atk' | 'def' | 'arm' | 'range' | 'level_req' | 'vocation_req' | 'price'>> & {
    weight?: number | null;
    magic_level?: number | null;
    magic_level_bonus?: number | null;
  };

interface ItemTooltipProps {
  item: TooltipItem;
  rarity?: ItemRarityData | null;
  quantity?: number;
  children: ReactNode;
  className?: string;
}

interface TooltipPosition {
  x: number;
  y: number;
}

const OFFSET = 14;

export function ItemTooltip({ item, rarity, quantity, children, className }: ItemTooltipProps) {
  const [visible, setVisible] = useState(false);
  const [position, setPosition] = useState<TooltipPosition>({ x: 0, y: 0 });

  const effectiveItem = useMemo(() => getEffectiveItem(item, rarity), [item, rarity]);
  const stats = useMemo(() => itemStats(item, effectiveItem), [item, effectiveItem]);
  const meta = useMemo(() => itemMeta(item), [item]);
  const rarityClasses = rarity ? RARITY_TOOLTIP_CLASSES[rarity.tier] : null;

  function moveTooltip(clientX: number, clientY: number) {
    setPosition(clampToViewport(clientX + OFFSET, clientY + OFFSET));
  }

  return (
    <>
      <span
        className={cn('inline-flex', className)}
        onMouseEnter={(event) => {
          moveTooltip(event.clientX, event.clientY);
          setVisible(true);
        }}
        onMouseMove={(event) => moveTooltip(event.clientX, event.clientY)}
        onMouseLeave={() => setVisible(false)}
        onFocus={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          moveTooltip(rect.left + rect.width / 2, rect.bottom);
          setVisible(true);
        }}
        onBlur={() => setVisible(false)}
      >
        {children}
      </span>

      {visible
        ? createPortal(
            <div
              className={cn(
                'pointer-events-none fixed z-[9999] w-64 rounded-md border bg-[#16120d]/95 p-3 text-xs text-stone-100 shadow-[0_14px_40px_rgba(0,0,0,0.65),inset_0_0_0_1px_rgba(255,255,255,0.05)] backdrop-blur-sm',
                rarityClasses?.panel ?? 'border-amber-500/35',
              )}
              style={{ left: position.x, top: position.y }}
              role="tooltip"
            >
              <div className="mb-2 border-b border-amber-500/20 pb-2">
                <div className="flex items-start justify-between gap-2">
                  <h3 className={cn('font-semibold leading-snug text-amber-200', rarityClasses?.title)}>
                    {effectiveItem.name}
                  </h3>
                  {quantity && quantity > 1 ? (
                    <span className="rounded border border-amber-400/25 bg-amber-950/40 px-1.5 py-0.5 text-[10px] font-semibold text-amber-100">
                      x{quantity}
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 text-[10px] uppercase tracking-wide text-stone-400">
                  {meta}
                </p>
                {rarity ? (
                  <p className={cn('mt-1 text-[10px] font-semibold uppercase tracking-wide', rarityClasses?.title)}>
                    {getRarityLabel(rarity)} rarity
                  </p>
                ) : null}
              </div>

              {item.description ? (
                <p className="mb-2 leading-relaxed text-stone-300">{item.description}</p>
              ) : null}

              {item.id && SPECIAL_ITEM_EFFECT_NOTES[item.id] ? (
                <p className="mb-2 border-l-2 border-amber-400/50 pl-2 text-[11px] leading-snug text-amber-100/95">
                  {SPECIAL_ITEM_EFFECT_NOTES[item.id]}
                </p>
              ) : null}

              {stats.length > 0 ? (
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                  {stats.map((stat) => (
                    <div key={stat.label} className="flex items-center justify-between gap-2">
                      <dt className="text-stone-400">{stat.label}</dt>
                      <dd className="font-semibold text-stone-100">{stat.value}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="text-stone-500">No combat stats.</p>
              )}
              {rarity?.attributes.length ? (
                <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 border-t border-amber-500/15 pt-2">
                  {rarity.attributes.map((attribute) => (
                    <div key={attribute.key} className="flex items-center justify-between gap-2">
                      <dt className="text-stone-400">{attribute.label}</dt>
                      <dd className={cn('font-semibold text-stone-100', rarityClasses?.title)}>
                        {rarityAttributeValue(attribute)}
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

const SPECIAL_ITEM_EFFECT_NOTES: Partial<Record<string, string>> = {
  amulet_of_loss:
    'Must be equipped in the amulet (neck) slot. Carrying it only in your backpack or depot does nothing. On hunt death it saves your backpack contents, then destroys only this equipped copy. Other equipped gear stays.',
};

const RARITY_TOOLTIP_CLASSES: Record<RarityTier, { panel: string; title: string }> = {
  common: { panel: 'border-stone-400/35', title: 'text-stone-100' },
  rare: { panel: 'border-sky-400/45 shadow-sky-950/40', title: 'text-sky-200' },
  epic: { panel: 'border-violet-400/55 shadow-violet-950/40', title: 'text-violet-200' },
  legendary: { panel: 'border-amber-300/65 shadow-amber-950/50', title: 'text-amber-200' },
  mythical: { panel: 'border-fuchsia-300/70 shadow-fuchsia-950/50', title: 'text-fuchsia-200' },
  world_ending: { panel: 'border-red-300/80 shadow-red-950/60', title: 'text-red-200' },
};

function itemStats(baseItem: TooltipItem, item: TooltipItem): Array<{ label: string; value: string }> {
  const stats: Array<{ label: string; value: string }> = [];
  if (positive(item.atk)) stats.push({ label: 'Attack', value: statValue(baseItem.atk, item.atk) });
  if (positive(item.def)) stats.push({ label: 'Defense', value: statValue(baseItem.def, item.def) });
  if (positive(item.arm)) stats.push({ label: 'Armor', value: statValue(baseItem.arm, item.arm) });
  if (positive(item.range) && item.range !== 1) stats.push({ label: 'Range', value: String(item.range) });
  if (positive(item.level_req)) stats.push({ label: 'Level', value: `${item.level_req}+` });
  if (item.vocation_req) stats.push({ label: 'Vocation', value: titleCaseList(item.vocation_req) });
  if (positive(item.magic_level)) stats.push({ label: 'Magic Level', value: `${item.magic_level}+` });
  if (positive(item.magic_level_bonus)) stats.push({ label: 'Magic Level', value: `+${item.magic_level_bonus}` });
  if (positive(item.weight)) stats.push({ label: 'Weight', value: `${item.weight} oz` });
  if (positive(item.price)) stats.push({ label: 'Value', value: `${item.price} gp` });
  return stats;
}

function statValue(base: number | null | undefined, effective: number): string {
  if (!positive(base) || effective <= base) return String(effective);
  return `${effective} (+${effective - base})`;
}

function itemMeta(item: TooltipItem): string {
  const slot = normalizeSlot(item.slot);
  const type = normalizeType(item.type);
  return item.slot === 'none' ? type : `${slot} | ${type}`;
}

function normalizeSlot(slot: string): string {
  if (slot === 'head' || slot === 'helmet') return 'Helmet';
  if (slot === 'none') return 'Backpack item';
  return titleCase(slot);
}

function normalizeType(type: string): string {
  if (type === 'weapon') return 'Weapon';
  return titleCase(type);
}

function titleCase(value: string): string {
  return value
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function titleCaseList(value: string): string {
  return value.split(',').map((part) => titleCase(part.trim())).join(', ');
}

function positive(value: number | null | undefined): value is number {
  return typeof value === 'number' && value > 0;
}

function clampToViewport(x: number, y: number): TooltipPosition {
  if (typeof window === 'undefined') return { x, y };
  const width = 272;
  const height = 260;
  return {
    x: Math.min(x, Math.max(8, window.innerWidth - width - 8)),
    y: Math.min(y, Math.max(8, window.innerHeight - height - 8)),
  };
}
