import { NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { getCharacterByUserId, getInventory, regenSoulPoints } from '@/lib/game/character-service';
import { applyFoodManaRegen } from '@/lib/game/food-mana-service';
import { computeRuneInfo, eatFoodForManaBuff } from '@/lib/game/rune-service';

/** Eat food to gain passive mana regen (works anywhere; not limited to /runes). */
export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  const me = await getCharacterByUserId(supabase, user.id);
  if (!me) return NextResponse.json({ error: 'No character' }, { status: 400 });

  const body = (await req.json().catch(() => ({}))) as { food_item_id?: string };
  if (!body.food_item_id) return NextResponse.json({ error: 'food_item_id required' }, { status: 400 });

  const service = createServiceClient();
  await regenSoulPoints(service, me);
  const afterSoul = (await getCharacterByUserId(supabase, user.id)) ?? me;
  const inventory = await getInventory(supabase, me.id);
  const res = await eatFoodForManaBuff(service, afterSoul, inventory, body.food_item_id);
  if ('error' in res) return NextResponse.json(res, { status: 400 });

  const afterEat = (await getCharacterByUserId(supabase, user.id)) ?? me;
  const afterFood = await applyFoodManaRegen(service, afterEat);
  const fresh = (await getCharacterByUserId(supabase, user.id)) ?? afterFood;
  const inv2 = await getInventory(supabase, me.id);
  const info = computeRuneInfo(fresh, inv2);
  return NextResponse.json({ ok: true, ...info });
}
