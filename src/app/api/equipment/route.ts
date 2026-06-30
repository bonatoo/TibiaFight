import { NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { parseRarity } from '@/lib/game/item-rarity';

const EQUIPMENT_SLOTS = new Set(['weapon', 'shield', 'helmet', 'head', 'armor', 'legs', 'boots', 'amulet', 'ring', 'ammo']);

interface EquipItem {
  id: string;
  slot: string;
  level_req: number;
  vocation_req: string | null;
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const inventoryId = typeof body?.inventory_id === 'string' ? body.inventory_id : null;
  const depotRowId = typeof body?.depot_row_id === 'string' ? body.depot_row_id : null;
  const action = body?.action as 'equip' | 'unequip';
  const source = body?.source === 'depot' ? 'depot' : 'inventory';
  const targetSlot = typeof body?.target_slot === 'string' ? body.target_slot : null;
  if (!['equip', 'unequip'].includes(action)) {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 });
  }

  const { data: character } = await supabase
    .from('characters')
    .select('id, vocation, level')
    .eq('user_id', user.id)
    .single();
  if (!character) return NextResponse.json({ error: 'No character' }, { status: 400 });

  const service = createServiceClient();

  if (action === 'unequip') {
    if (!inventoryId) return NextResponse.json({ error: 'inventory_id required' }, { status: 400 });
    const { data: inv } = await supabase
      .from('inventory')
      .select('id, equipped_slot')
      .eq('id', inventoryId)
      .eq('character_id', character.id)
      .maybeSingle();
    if (!inv) return NextResponse.json({ error: 'Item not in your inventory' }, { status: 404 });
    await service.from('inventory').update({ equipped_slot: null }).eq('id', inv.id);
    return NextResponse.json({ ok: true });
  }

  if (source === 'depot') {
    if (!depotRowId) return NextResponse.json({ error: 'depot_row_id required' }, { status: 400 });
    const { data: dep } = await supabase
      .from('depot')
      .select('id, item_id, quantity, rarity, item:items(*)')
      .eq('id', depotRowId)
      .eq('character_id', character.id)
      .maybeSingle();
    if (!dep) return NextResponse.json({ error: 'Item not in your depot' }, { status: 404 });

    const item = dep.item as unknown as EquipItem;
    const rarity = parseRarity((dep as { rarity?: unknown }).rarity);
    const invalid = validateEquip(character, item, targetSlot);
    if (invalid) return invalid;
    const equippedSlot = equipmentSlotForItem(item.slot);

    await service
      .from('inventory')
      .update({ equipped_slot: null })
      .eq('character_id', character.id)
      .eq('equipped_slot', equippedSlot);

    const quantity = (dep as { quantity: number }).quantity;
    if (quantity <= 1) {
      await service.from('depot').delete().eq('id', dep.id);
    } else {
      await service.from('depot').update({ quantity: quantity - 1 }).eq('id', dep.id);
    }

    await service.from('inventory').insert({
      character_id: character.id,
      item_id: item.id,
      quantity: 1,
      equipped_slot: equippedSlot,
      rarity,
    });
    return NextResponse.json({ ok: true });
  }

  if (!inventoryId) return NextResponse.json({ error: 'inventory_id required' }, { status: 400 });
  const { data: inv } = await supabase
    .from('inventory')
    .select('id, equipped_slot, item:items(*)')
    .eq('id', inventoryId)
    .eq('character_id', character.id)
    .maybeSingle();
  if (!inv) return NextResponse.json({ error: 'Item not in your inventory' }, { status: 404 });
  const item = inv.item as unknown as EquipItem;
  const invalid = validateEquip(character, item, targetSlot);
  if (invalid) return invalid;
  const equippedSlot = equipmentSlotForItem(item.slot);

  // Unequip whatever is in that slot already.
  await service
    .from('inventory')
    .update({ equipped_slot: null })
    .eq('character_id', character.id)
    .eq('equipped_slot', equippedSlot);

  await service.from('inventory').update({ equipped_slot: equippedSlot }).eq('id', inv.id);
  return NextResponse.json({ ok: true });
}

function validateEquip(
  character: { vocation: string; level: number },
  item: EquipItem,
  targetSlot: string | null,
) {
  const itemSlot = equipmentSlotForItem(item.slot);
  const requestedSlot = targetSlot ? equipmentSlotForItem(targetSlot) : null;
  if (!itemSlot) {
    return NextResponse.json({ error: 'Cannot equip that item' }, { status: 400 });
  }
  if (targetSlot && requestedSlot !== itemSlot) {
    return NextResponse.json({ error: `That item belongs in the ${itemSlot} slot` }, { status: 400 });
  }
  if (character.level < item.level_req) {
    return NextResponse.json({ error: `Requires level ${item.level_req}` }, { status: 400 });
  }
  if (item.vocation_req && !item.vocation_req.split(',').includes(character.vocation)) {
    return NextResponse.json({ error: 'Wrong vocation' }, { status: 400 });
  }
  return null;
}

function equipmentSlotForItem(slot: string | null | undefined): string | null {
  if (!slot || !EQUIPMENT_SLOTS.has(slot)) return null;
  return slot === 'head' ? 'helmet' : slot;
}
