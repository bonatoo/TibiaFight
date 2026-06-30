import type { ItemRow } from '@/lib/game/character-service';

export type DepotTabId =
  | 'all'
  | 'weapons'
  | 'shields'
  | 'armor'
  | 'jewelry'
  | 'runes'
  | 'potions'
  | 'food'
  | 'other';

export const DEPOT_TAB_ORDER: { id: DepotTabId; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'weapons', label: 'Weapons' },
  { id: 'shields', label: 'Shields' },
  { id: 'armor', label: 'Armor' },
  { id: 'jewelry', label: 'Amulets / Rings' },
  { id: 'runes', label: 'Runes' },
  { id: 'potions', label: 'Potions' },
  { id: 'food', label: 'Food' },
  { id: 'other', label: 'Other' },
];

function inNamedCategory(item: ItemRow): boolean {
  if (item.slot === 'weapon' || item.slot === 'shield') return true;
  if (['helmet', 'armor', 'legs', 'boots'].includes(item.slot)) return true;
  if (item.slot === 'amulet' || item.slot === 'ring') return true;
  if (item.type === 'rune' || item.type === 'potion' || item.type === 'food') return true;
  return false;
}

export function depotTabMatches(tab: DepotTabId, item: ItemRow): boolean {
  if (tab === 'all') return true;
  if (tab === 'other') return !inNamedCategory(item);
  if (tab === 'weapons') return item.slot === 'weapon';
  if (tab === 'shields') return item.slot === 'shield';
  if (tab === 'armor') return ['helmet', 'armor', 'legs', 'boots'].includes(item.slot);
  if (tab === 'jewelry') return item.slot === 'amulet' || item.slot === 'ring';
  if (tab === 'runes') return item.type === 'rune';
  if (tab === 'potions') return item.type === 'potion';
  if (tab === 'food') return item.type === 'food';
  return false;
}
