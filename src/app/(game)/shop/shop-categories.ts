import type { ItemRow } from '@/lib/game/character-service';

export type ShopCategory = 'equipment' | 'magic' | 'food';

const EQUIPMENT_SLOTS = new Set([
  'weapon', 'shield', 'head', 'helmet', 'armor', 'legs', 'boots', 'amulet', 'ring',
]);

/**
 * Maps a raw item row to a Tibia 7.4 sub-shop bucket.
 *
 *  - equipment: anything that occupies a body slot (weapons, armor parts).
 *  - magic:     consumable potions and runes (filled or blank).
 *  - food:      classic Tibia food items.
 *
 * Items that don't fit (e.g. monster loot kept only for selling) return
 * null so they never appear in any shop tab.
 */
export function categoryForItem(item: ItemRow): ShopCategory | null {
  if (EQUIPMENT_SLOTS.has(item.slot)) return 'equipment';
  if (item.type === 'potion' || item.type === 'rune') return 'magic';
  if (item.type === 'food') return 'food';
  return null;
}

export function filterShopItems(items: ItemRow[], category: ShopCategory): ItemRow[] {
  return items.filter((i) => categoryForItem(i) === category);
}

/** Items the NPC for this sub-shop will buy from your backpack (strict slot/type match). */
export function canSellAtShop(item: ItemRow, shopCategory: ShopCategory): boolean {
  if (categoryForItem(item) !== shopCategory) return false;
  switch (shopCategory) {
    case 'equipment':
      return EQUIPMENT_SLOTS.has(item.slot);
    case 'magic':
      return item.slot === 'none' && (item.type === 'potion' || item.type === 'rune');
    case 'food':
      return item.slot === 'none' && item.type === 'food';
    default:
      return false;
  }
}

export const CATEGORY_META: Record<ShopCategory, { label: string; tagline: string; href: string }> = {
  equipment: {
    label: 'Equipment Shop',
    tagline: 'Weapons, armor, helmets, legs, boots and shields.',
    href: '/shop/equipment',
  },
  magic: {
    label: 'Magic Shop',
    tagline: 'Health & mana potions plus blank runes for crafting.',
    href: '/shop/magic',
  },
  food: {
    label: 'Food Shop',
    tagline: 'Bread, ham, fish and other traveller staples.',
    href: '/shop/food',
  },
};
