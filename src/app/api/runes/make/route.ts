import { NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { getCharacterByUserId, getInventory, regenSoulPoints } from '@/lib/game/character-service';
import { applyFoodManaRegen } from '@/lib/game/food-mana-service';
import { craftRune } from '@/lib/game/rune-service';

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  const me = await getCharacterByUserId(supabase, user.id);
  if (!me) return NextResponse.json({ error: 'No character' }, { status: 400 });

  const body = (await req.json().catch(() => ({}))) as {
    spell_id?: string;
    casts?: number;
  };
  if (!body.spell_id) return NextResponse.json({ error: 'spell_id required' }, { status: 400 });
  const casts = Math.max(1, Math.min(50, body.casts ?? 1));

  const service = createServiceClient();
  await regenSoulPoints(service, me);
  const afterSoul = (await getCharacterByUserId(supabase, user.id)) ?? me;
  await applyFoodManaRegen(service, afterSoul);
  const fresh = (await getCharacterByUserId(supabase, user.id)) ?? afterSoul;
  const inventory = await getInventory(supabase, fresh.id);
  const res = await craftRune(service, fresh, inventory, body.spell_id, casts);
  if ('error' in res) {
    const status = res.error === 'Rune on cooldown.' ? 429 : 400;
    return NextResponse.json(res, { status });
  }
  return NextResponse.json(res);
}
