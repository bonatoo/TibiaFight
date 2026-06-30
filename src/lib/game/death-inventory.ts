import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import type { InventoryRow } from './character-service';

/** Item id — effect applies only while worn in the **amulet** slot (`equipped_slot === 'amulet'`). Not depot; backpack stacks do nothing unless equipped. */
export const AMULET_OF_LOSS_ITEM_ID = 'amulet_of_loss';

/** True only if Amulet of Loss is worn in the neck/amulet slot (not merely in backpack inventory). */
export function hasAmuletOfLossEquipped(inventory: InventoryRow[]): boolean {
  return inventory.some(
    (r) => r.equipped_slot === 'amulet' && r.item.id === AMULET_OF_LOSS_ITEM_ID,
  );
}

/** Deletes unequipped inventory rows only (items on the body stay). */
export async function wipeBackpackOnTempleDeathIfNeeded(
  service: SupabaseClient,
  characterId: string,
  amuletProtected: boolean,
): Promise<boolean> {
  if (amuletProtected) return false;
  const { error } = await service
    .from('inventory')
    .delete()
    .eq('character_id', characterId)
    .is('equipped_slot', null);
  if (error) throw new Error(error.message);
  return true;
}

/** Removes only the **equipped** amulet-slot row — never deletes backpack-only copies of this item id. */
export async function destroyEquippedAmuletOfLossAfterDeath(
  service: SupabaseClient,
  characterId: string,
): Promise<boolean> {
  const { data: row, error } = await service
    .from('inventory')
    .select('id, quantity')
    .eq('character_id', characterId)
    .eq('equipped_slot', 'amulet')
    .eq('item_id', AMULET_OF_LOSS_ITEM_ID)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!row) return false;
  const qty = row.quantity ?? 1;
  if (qty <= 1) {
    const { error: delErr } = await service.from('inventory').delete().eq('id', row.id);
    if (delErr) throw new Error(delErr.message);
  } else {
    const { error: upErr } = await service
      .from('inventory')
      .update({ quantity: qty - 1, equipped_slot: null })
      .eq('id', row.id);
    if (upErr) throw new Error(upErr.message);
  }
  return true;
}
