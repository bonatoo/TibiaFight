import { NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { getCharacterByUserId, getInventory, regenSoulPoints } from '@/lib/game/character-service';
import { applyFoodManaRegen } from '@/lib/game/food-mana-service';
import { computeRuneInfo } from '@/lib/game/rune-service';

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  const me = await getCharacterByUserId(supabase, user.id);
  if (!me) return NextResponse.json({ error: 'No character' }, { status: 400 });

  const service = createServiceClient();
  await regenSoulPoints(service, me);
  const afterSoul = (await getCharacterByUserId(supabase, user.id)) ?? me;
  const afterFood = await applyFoodManaRegen(service, afterSoul);
  const fresh = (await getCharacterByUserId(supabase, user.id)) ?? afterFood;
  const inventory = await getInventory(supabase, me.id);
  const info = computeRuneInfo(fresh, inventory);
  return NextResponse.json({
    character: {
      id: me.id,
      name: me.name,
      vocation: me.vocation,
      level: me.level,
    },
    ...info,
  });
}
