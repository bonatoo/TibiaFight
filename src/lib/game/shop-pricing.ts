import type { ItemRow } from './character-service';

/** Classic NPC buyback ratio (7.4-style; ~55% of shop buy price). */
export const NPC_SHOP_SELL_RATIO = 0.55;

/** @deprecated Use NPC_SHOP_SELL_RATIO — kept for readability in balance notes. */
export const EQUIPMENT_NPC_SELL_RATIO = NPC_SHOP_SELL_RATIO;

/** Gold per unit when selling to an NPC shop. `0` means no valid buy price. */
export function npcShopSellPricePerUnit(item: Pick<ItemRow, 'price'>): number {
  if (!item.price || item.price <= 0) return 0;
  return Math.max(1, Math.floor(item.price * NPC_SHOP_SELL_RATIO));
}
