import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import type { ItemRow } from './character-service';
import { addToDepot, consumeDepotStack, consumeInventoryStack, STACK_CAP } from './depot-service';
import { MAX_ACTIVE_LISTINGS, type MarketListingRow } from './market-types';
import { parseRarity, type ItemRarityData } from './item-rarity';

export type { MarketListingRow };
export { MAX_ACTIVE_LISTINGS };

export async function countSellerListings(service: SupabaseClient, sellerId: string): Promise<number> {
  const { count } = await service.from('market_listings').select('*', { count: 'exact', head: true }).eq('seller_id', sellerId);
  return count ?? 0;
}

export interface ListMarketOptions {
  q?: string;
  type?: string;
  limit?: number;
  offset?: number;
}

export interface ListMarketResult {
  rows: MarketListingRow[];
  total: number;
  error?: string;
}

function mapListingRow(row: Record<string, unknown>): MarketListingRow | null {
  const item = row.item as ItemRow | null;
  if (!item?.id || !item.name) return null;
  const sellerValue = row.characters as { name: string } | { name: string }[] | null;
  const seller = Array.isArray(sellerValue) ? sellerValue[0] : sellerValue;
  return {
    id: row.id as string,
    seller_id: row.seller_id as string,
    item_id: row.item_id as string,
    quantity: row.quantity as number,
    price_gold: row.price_gold as number,
    status: ((row.status as MarketListingRow['status']) ?? 'active') as MarketListingRow['status'],
    created_at: row.created_at as string,
    rarity: parseRarity(row.rarity),
    item,
    seller_name: seller?.name ?? '?',
  };
}

export async function listMarketListings(
  supabase: SupabaseClient,
  opts: ListMarketOptions,
): Promise<ListMarketResult> {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100);
  const offset = Math.max(opts.offset ?? 0, 0);
  const qq = (opts.q ?? '').trim();
  const typeFilter = (opts.type ?? '').trim();

  let itemIds: string[] | null = null;

  if (typeFilter) {
    const { data: typeItems, error } = await supabase.from('items').select('id').eq('type', typeFilter);
    if (error) return { rows: [], total: 0, error: 'Could not load market listings.' };
    itemIds = (typeItems ?? []).map((r) => (r as { id: string }).id);
    if (itemIds.length === 0) {
      return { rows: [], total: 0 };
    }
  }

  if (qq) {
    const { data: nameHits, error: nameErr } = await supabase.from('items').select('id').ilike('name', `%${qq}%`);
    const { data: idHit, error: idErr } = await supabase.from('items').select('id').eq('id', qq).maybeSingle();
    if (nameErr || idErr) return { rows: [], total: 0, error: 'Could not search market listings.' };
    const searchSet = new Set<string>();
    for (const r of nameHits ?? []) searchSet.add((r as { id: string }).id);
    if (idHit) searchSet.add((idHit as { id: string }).id);
    const searchIds = [...searchSet];
    if (searchIds.length === 0) {
      return { rows: [], total: 0 };
    }
    if (itemIds) {
      const allow = new Set(itemIds);
      itemIds = searchIds.filter((id) => allow.has(id));
    } else {
      itemIds = searchIds;
    }
    if (itemIds.length === 0) {
      return { rows: [], total: 0 };
    }
  }

  let q = supabase
    .from('market_listings')
    .select(
      'id, seller_id, item_id, quantity, price_gold, status, created_at, rarity, item:items(*), characters(name)',
      { count: 'exact' },
    )
    .eq('status', 'active')
    .order('created_at', { ascending: false });

  if (itemIds !== null) {
    q = q.in('item_id', itemIds);
  }

  const { data, count, error } = await q.range(offset, offset + limit - 1);
  if (error) return { rows: [], total: 0, error: 'Could not load market listings.' };

  const rows = (data ?? [])
    .map((row: Record<string, unknown>) => mapListingRow(row))
    .filter((row): row is MarketListingRow => row !== null);

  return { rows, total: count ?? rows.length };
}

export async function listMyListings(supabase: SupabaseClient, sellerId: string): Promise<MarketListingRow[]> {
  const { data, error } = await supabase
    .from('market_listings')
    .select('id, seller_id, item_id, quantity, price_gold, status, created_at, rarity, item:items(*), characters(name)')
    .eq('seller_id', sellerId)
    .eq('status', 'active')
    .order('created_at', { ascending: false });
  if (error) return [];
  return (data ?? [])
    .map((row: Record<string, unknown>) => mapListingRow(row))
    .filter((row): row is MarketListingRow => row !== null);
}

export async function createListing(
  service: SupabaseClient,
  sellerId: string,
  input: {
    from: 'inventory' | 'depot';
    row_id: string;
    quantity: number;
    price_gold: number;
  },
  itemMap: Map<string, ItemRow>,
): Promise<{ ok: true; listing_id: string } | { error: string }> {
  const price = Math.floor(Number(input.price_gold));
  if (!Number.isFinite(price) || price < 1) {
    return { error: 'Price must be at least 1 gp.' };
  }
  const qty = Math.floor(Number(input.quantity));
  if (!Number.isFinite(qty) || qty < 1 || qty > STACK_CAP) {
    return { error: `Quantity must be 1–${STACK_CAP}.` };
  }

  const n = await countSellerListings(service, sellerId);
  if (n >= MAX_ACTIVE_LISTINGS) {
    return { error: `You may only have ${MAX_ACTIVE_LISTINGS} active offers.` };
  }

  let itemId: string;
  let item: ItemRow;
  let rarity: ItemRarityData | null = null;

  if (input.from === 'inventory') {
    const { data: inv } = await service
      .from('inventory')
      .select('id, item_id, quantity, equipped_slot, character_id, rarity')
      .eq('id', input.row_id)
      .eq('character_id', sellerId)
      .single();
    if (!inv) return { error: 'Item not found.' };
    const r = inv as { item_id: string; quantity: number; equipped_slot: string | null; rarity: unknown };
    if (r.equipped_slot) return { error: 'Unequip the item first.' };
    if (r.quantity < qty) return { error: 'Not enough items.' };
    itemId = r.item_id;
    const it = itemMap.get(itemId);
    if (!it) return { error: 'Unknown item.' };
    item = it;
    rarity = parseRarity(r.rarity);
    const ok = await consumeInventoryStack(service, sellerId, input.row_id, qty);
    if (!ok) return { error: 'Could not reserve items.' };
  } else {
    const { data: dep } = await service
      .from('depot')
      .select('id, item_id, quantity, character_id, rarity')
      .eq('id', input.row_id)
      .eq('character_id', sellerId)
      .single();
    if (!dep) return { error: 'Item not found.' };
    const r = dep as { item_id: string; quantity: number; rarity: unknown };
    if (r.quantity < qty) return { error: 'Not enough items.' };
    itemId = r.item_id;
    const it = itemMap.get(itemId);
    if (!it) return { error: 'Unknown item.' };
    item = it;
    rarity = parseRarity(r.rarity);
    const ok = await consumeDepotStack(service, sellerId, input.row_id, qty);
    if (!ok) return { error: 'Could not reserve items.' };
  }

  const { data: inserted, error } = await service
    .from('market_listings')
    .insert({ seller_id: sellerId, item_id: itemId, quantity: qty, price_gold: price, status: 'active', rarity })
    .select('id')
    .single();

  if (error) {
    await addToDepot(service, sellerId, itemId, qty, item, rarity);
    return { error: 'Could not create listing.' };
  }

  return { ok: true, listing_id: (inserted as { id: string }).id };
}

export async function buyListing(
  service: SupabaseClient,
  buyerCharacterId: string,
  listingId: string,
): Promise<{ ok: true } | { error: string }> {
  const { data, error } = await service.rpc('market_buy', {
    p_listing_id: listingId,
    p_buyer_id: buyerCharacterId,
  });
  if (error) {
    return { error: error.message ?? 'Purchase failed.' };
  }
  const j = data as { ok?: boolean; error?: string } | null;
  if (!j?.ok) {
    const code = j?.error ?? 'unknown';
    const human: Record<string, string> = {
      not_enough_gold: 'Not enough gold.',
      cannot_buy_own_listing: 'You cannot buy your own offer.',
      listing_not_found: 'That offer is no longer available.',
      buyer_not_found: 'Character not found.',
      server_error: 'Purchase failed. Try again.',
    };
    return { error: human[code] ?? code };
  }
  return { ok: true };
}

export async function cancelListing(
  service: SupabaseClient,
  sellerId: string,
  listingId: string,
  itemMap: Map<string, ItemRow>,
): Promise<{ ok: true } | { error: string }> {
  const { data: list, error: fetchErr } = await service.from('market_listings').select('*').eq('id', listingId).single();
  if (fetchErr || !list) return { error: 'Listing not found.' };
  const row = list as { seller_id: string; item_id: string; quantity: number; rarity: unknown };
  if (row.seller_id !== sellerId) return { error: 'Not your listing.' };

  const item = itemMap.get(row.item_id);
  if (!item) return { error: 'Unknown item.' };

  const { error: delErr } = await service.from('market_listings').delete().eq('id', listingId).eq('seller_id', sellerId);
  if (delErr) return { error: 'Could not cancel.' };

  const added = await addToDepot(service, sellerId, row.item_id, row.quantity, item, parseRarity(row.rarity));
  if ('error' in added) return added;
  return { ok: true };
}
