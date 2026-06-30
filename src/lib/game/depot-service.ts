import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import type { DepotRow, ItemRow } from './character-service';
import { parseRarity, type ItemRarityData } from './item-rarity';

export const STACK_CAP = 100;

export async function getDepot(supabase: SupabaseClient, characterId: string): Promise<DepotRow[]> {
  const { data } = await supabase
    .from('depot')
    .select('id, character_id, item_id, quantity, acquired_at, rarity, item:items(*)')
    .eq('character_id', characterId)
    .order('acquired_at', { ascending: true });
  return ((data as unknown as DepotRow[]) ?? []).map((row) => ({
    ...row,
    rarity: parseRarity(row.rarity),
  }));
}

export async function consumeInventoryStack(
  service: SupabaseClient,
  _characterId: string,
  rowId: string,
  quantity: number,
): Promise<boolean> {
  const { data: row, error } = await service.from('inventory').select('id, quantity, equipped_slot').eq('id', rowId).single();
  if (error || !row || (row as { equipped_slot: string | null }).equipped_slot) return false;
  const q = (row as { quantity: number }).quantity;
  if (q < quantity) return false;
  const newQ = q - quantity;
  const result =
    newQ <= 0
      ? await service.from('inventory').delete().eq('id', rowId)
      : await service.from('inventory').update({ quantity: newQ }).eq('id', rowId);
  if (result.error) return false;
  return true;
}

export async function consumeDepotStack(
  service: SupabaseClient,
  characterId: string,
  rowId: string,
  quantity: number,
): Promise<boolean> {
  const { data: row, error } = await service.from('depot').select('id, quantity, character_id').eq('id', rowId).single();
  if (error || !row || (row as { character_id: string }).character_id !== characterId) return false;
  const q = (row as { quantity: number }).quantity;
  if (q < quantity) return false;
  const newQ = q - quantity;
  const result =
    newQ <= 0
      ? await service.from('depot').delete().eq('id', rowId)
      : await service.from('depot').update({ quantity: newQ }).eq('id', rowId);
  if (result.error) return false;
  return true;
}

/** Add quantity to depot, merging stackables (slot none) up to STACK_CAP; equipment gets one row per item. */
export async function countDepotRows(service: SupabaseClient, characterId: string): Promise<number> {
  const { count, error } = await service
    .from('depot')
    .select('*', { count: 'exact', head: true })
    .eq('character_id', characterId);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export async function addToDepot(
  service: SupabaseClient,
  characterId: string,
  itemId: string,
  quantity: number,
  item: Pick<ItemRow, 'slot'>,
  rarity: ItemRarityData | null = null,
  opts?: { maxDepotRows?: number },
): Promise<{ ok: true } | { error: string }> {
  let rem = quantity;
  if (item.slot === 'none' && !rarity) {
    while (rem > 0) {
      const { data: partial, error: findErr } = await service
        .from('depot')
        .select('id, quantity')
        .eq('character_id', characterId)
        .eq('item_id', itemId)
        .lt('quantity', STACK_CAP)
        .order('quantity', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (findErr) return { error: 'Could not read depot.' };
      const p = partial as { id: string; quantity: number } | null;
      if (p) {
        const room = STACK_CAP - p.quantity;
        const add = Math.min(rem, room);
        const { error } = await service.from('depot').update({ quantity: p.quantity + add }).eq('id', p.id);
        if (error) return { error: 'Could not add item to depot.' };
        rem -= add;
      } else {
        if (opts?.maxDepotRows != null) {
          const n = await countDepotRows(service, characterId);
          if (n >= opts.maxDepotRows) {
            return {
              error: 'Depot is full. Premium Account adds more depot rows.',
            };
          }
        }
        const chunk = Math.min(rem, STACK_CAP);
        const { error } = await service.from('depot').insert({ character_id: characterId, item_id: itemId, quantity: chunk });
        if (error) return { error: 'Could not add item to depot.' };
        rem -= chunk;
      }
    }
  } else {
    if (opts?.maxDepotRows != null) {
      const n = await countDepotRows(service, characterId);
      if (n + rem > opts.maxDepotRows) {
        return {
          error: 'Depot is full. Premium Account adds more depot rows.',
        };
      }
    }
    for (let i = 0; i < rem; i++) {
      const { error } = await service.from('depot').insert({ character_id: characterId, item_id: itemId, quantity: 1, rarity });
      if (error) return { error: 'Could not add item to depot.' };
    }
  }
  return { ok: true };
}

export async function moveToDepot(
  service: SupabaseClient,
  characterId: string,
  inventoryRowId: string,
  quantity: number,
  itemById: Map<string, ItemRow>,
  depotRowCap?: number,
): Promise<{ ok: true } | { error: string }> {
  if (quantity < 1 || quantity > STACK_CAP) return { error: 'Invalid quantity.' };
  const { data: inv, error } = await service
    .from('inventory')
    .select('id, item_id, quantity, equipped_slot, rarity')
    .eq('id', inventoryRowId)
    .eq('character_id', characterId)
    .single();
  if (error || !inv) return { error: 'Item not found.' };
  const row = inv as { item_id: string; quantity: number; equipped_slot: string | null; rarity: ItemRarityData | null };
  if (row.equipped_slot) return { error: 'Unequip the item first.' };
  if (row.quantity < quantity) return { error: 'Not enough items.' };
  const item = itemById.get(row.item_id);
  if (!item) return { error: 'Unknown item.' };

  const ok = await consumeInventoryStack(service, characterId, inventoryRowId, quantity);
  if (!ok) return { error: 'Could not move item.' };
  const added = await addToDepot(service, characterId, row.item_id, quantity, item, parseRarity(row.rarity), {
    maxDepotRows: depotRowCap,
  });
  if ('error' in added) return added;
  return { ok: true };
}

export async function moveToInventory(
  service: SupabaseClient,
  characterId: string,
  depotRowId: string,
  quantity: number,
  itemById: Map<string, ItemRow>,
): Promise<{ ok: true } | { error: string }> {
  if (quantity < 1 || quantity > STACK_CAP) return { error: 'Invalid quantity.' };
  const { data: dep, error } = await service
    .from('depot')
    .select('id, item_id, quantity, character_id, rarity')
    .eq('id', depotRowId)
    .eq('character_id', characterId)
    .single();
  if (error || !dep) return { error: 'Item not found.' };
  const row = dep as { item_id: string; quantity: number; rarity: ItemRarityData | null };
  if (row.quantity < quantity) return { error: 'Not enough items.' };
  const item = itemById.get(row.item_id);
  if (!item) return { error: 'Unknown item.' };

  const ok = await consumeDepotStack(service, characterId, depotRowId, quantity);
  if (!ok) return { error: 'Could not move item.' };

  const CONSUMABLE_STACK_CAP = STACK_CAP;
  const rarity = parseRarity(row.rarity);
  if (item.slot === 'none' && !rarity) {
    let rem = quantity;
    while (rem > 0) {
      const { data: partial, error: findErr } = await service
        .from('inventory')
        .select('id, quantity')
        .eq('character_id', characterId)
        .eq('item_id', row.item_id)
        .is('equipped_slot', null)
        .lt('quantity', CONSUMABLE_STACK_CAP)
        .order('quantity', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (findErr) return { error: 'Could not read backpack.' };
      const p = partial as { id: string; quantity: number } | null;
      if (p) {
        const room = CONSUMABLE_STACK_CAP - p.quantity;
        const add = Math.min(rem, room);
        const { error } = await service.from('inventory').update({ quantity: p.quantity + add }).eq('id', p.id);
        if (error) return { error: 'Could not move item.' };
        rem -= add;
      } else {
        const chunk = Math.min(rem, CONSUMABLE_STACK_CAP);
        const { error } = await service.from('inventory').insert({
          character_id: characterId,
          item_id: row.item_id,
          quantity: chunk,
          equipped_slot: null,
        });
        if (error) return { error: 'Could not move item.' };
        rem -= chunk;
      }
    }
  } else {
    for (let i = 0; i < quantity; i++) {
      const { error } = await service.from('inventory').insert({
        character_id: characterId,
        item_id: row.item_id,
        quantity: 1,
        equipped_slot: null,
        rarity,
      });
      if (error) return { error: 'Could not move item.' };
    }
  }

  return { ok: true };
}
