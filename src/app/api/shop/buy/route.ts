import { NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const itemId = body?.item_id as string;
  if (!itemId) return NextResponse.json({ error: 'Missing item_id' }, { status: 400 });

  const { data: character } = await supabase
    .from('characters')
    .select('id, gold, level, vocation')
    .eq('user_id', user.id)
    .single();
  if (!character) return NextResponse.json({ error: 'No character' }, { status: 400 });

  const { data: item } = await supabase.from('items').select('*').eq('id', itemId).single();
  if (!item) return NextResponse.json({ error: 'Item not found' }, { status: 404 });

  if (character.level < item.level_req) {
    return NextResponse.json({ error: `Requires level ${item.level_req}` }, { status: 400 });
  }
  if (item.vocation_req && !item.vocation_req.split(',').includes(character.vocation)) {
    return NextResponse.json({ error: 'Wrong vocation' }, { status: 400 });
  }
  if (character.gold < item.price) {
    return NextResponse.json({ error: 'Not enough gold' }, { status: 400 });
  }

  const service = createServiceClient();
  // Stack consumables up to a cap of 100 per slot (potions, junk, etc.).
  const CONSUMABLE_STACK_CAP = 100;
  if (item.slot === 'none') {
    const { data: existing } = await service
      .from('inventory')
      .select('id, quantity')
      .eq('character_id', character.id)
      .eq('item_id', itemId)
      .is('equipped_slot', null)
      .maybeSingle();
    if (existing) {
      if (existing.quantity >= CONSUMABLE_STACK_CAP) {
        return NextResponse.json(
          { error: `Stack limit reached (${CONSUMABLE_STACK_CAP}).` },
          { status: 400 },
        );
      }
      await service
        .from('inventory')
        .update({ quantity: existing.quantity + 1 })
        .eq('id', existing.id);
    } else {
      await service.from('inventory').insert({ character_id: character.id, item_id: itemId });
    }
  } else {
    /* Shop stock is always normal quality — rarity rolls only come from hunt loot. */
    await service.from('inventory').insert({ character_id: character.id, item_id: itemId });
  }

  await service
    .from('characters')
    .update({ gold: character.gold - item.price })
    .eq('id', character.id);

  return NextResponse.json({ ok: true });
}
