import type { ItemRow } from './character-service';
import type { ItemRarityData } from './item-rarity';

/** Max active listings per character (7.4-style balance). */
export const MAX_ACTIVE_LISTINGS = 20;

export interface MarketListingRow {
  id: string;
  seller_id: string;
  item_id: string;
  quantity: number;
  price_gold: number;
  /** Escrow rows are always `active` (row removed on buy/cancel). */
  status: 'active' | 'sold' | 'cancelled';
  created_at: string;
  rarity: ItemRarityData | null;
  item: ItemRow;
  seller_name: string;
}
