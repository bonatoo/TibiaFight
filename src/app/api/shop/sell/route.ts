import { NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import type { ItemRow } from '@/lib/game/character-service';
import { canSellAtShop, type ShopCategory } from '@/app/(game)/shop/shop-categories';
import { npcShopSellPricePerUnit } from '@/lib/game/shop-pricing';

const SHOP_CATEGORIES = new Set<ShopCategory>(['equipment', 'magic', 'food']);

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const inventoryId = body?.inventory_id as string | undefined;
  const shopCategory = body?.shop_category as ShopCategory | undefined;
  const quantityRaw = body?.quantity;
  const quantity =
    typeof quantityRaw === 'number' && Number.isFinite(quantityRaw)
      ? Math.floor(quantityRaw)
      : 1;

  if (!inventoryId) return NextResponse.json({ error: 'Missing inventory_id' }, { status: 400 });
  if (!shopCategory || !SHOP_CATEGORIES.has(shopCategory)) {
    return NextResponse.json({ error: 'Missing or invalid shop_category' }, { status: 400 });
  }
  if (quantity < 1) return NextResponse.json({ error: 'Invalid quantity' }, { status: 400 });

  const { data: character } = await supabase
    .from('characters')
    .select('id, gold')
    .eq('user_id', user.id)
    .maybeSingle();
  if (!character) return NextResponse.json({ error: 'No character' }, { status: 400 });

  const service = createServiceClient();

  const { data: row, error: fetchErr } = await service
    .from('inventory')
    .select('id, character_id, item_id, quantity, equipped_slot, item:items(*)')
    .eq('id', inventoryId)
    .eq('character_id', character.id)
    .maybeSingle();

  if (fetchErr) return NextResponse.json({ error: fetchErr.message }, { status: 500 });
  if (!row) return NextResponse.json({ error: 'Item not in backpack' }, { status: 404 });

  const inv = row as {
    id: string;
    quantity: number;
    equipped_slot: string | null;
    item: ItemRow | ItemRow[] | null;
  };
  const item = Array.isArray(inv.item) ? inv.item[0] : inv.item;
  if (!item) return NextResponse.json({ error: 'Item not found' }, { status: 404 });

  if (inv.equipped_slot) {
    return NextResponse.json({ error: 'Unequip this item before selling it.' }, { status: 400 });
  }
  if (!canSellAtShop(item, shopCategory)) {
    return NextResponse.json({ error: 'This trader will not buy that item.' }, { status: 400 });
  }

  const unitPrice = npcShopSellPricePerUnit(item);
  if (unitPrice <= 0) {
    return NextResponse.json({ error: 'This item cannot be sold.' }, { status: 400 });
  }

  const invQty = Number(inv.quantity);
  if (!Number.isFinite(invQty) || invQty < 1) {
    return NextResponse.json({ error: 'Invalid stack' }, { status: 400 });
  }
  if (quantity > invQty) {
    return NextResponse.json({ error: 'Not enough items in stack.' }, { status: 400 });
  }

  const payout = unitPrice * quantity;
  const newQty = invQty - quantity;

  if (newQty <= 0) {
    const { error: delErr } = await service.from('inventory').delete().eq('id', inv.id);
    if (delErr) return NextResponse.json({ error: delErr.message }, { status: 500 });
  } else {
    const { error: updErr } = await service
      .from('inventory')
      .update({ quantity: newQty })
      .eq('id', inv.id);
    if (updErr) return NextResponse.json({ error: updErr.message }, { status: 500 });
  }

  const { error: goldErr } = await service
    .from('characters')
    .update({ gold: character.gold + payout })
    .eq('id', character.id);
  if (goldErr) return NextResponse.json({ error: goldErr.message }, { status: 500 });

  return NextResponse.json({ ok: true, gold_gained: payout, quantity_sold: quantity });
}
