import { NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { getCharacterByUserId, getInventory, regenSoulPoints } from '@/lib/game/character-service';
import { applyFoodManaRegen } from '@/lib/game/food-mana-service';
import { runAndPersistHunt } from '@/lib/game/hunting-service';

const ALLOWED_DURATIONS = new Set([15, 30, 60, 120]);

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as {
    place_id?: string;
    duration_minutes?: number;
    lootbag_enabled?: boolean;
  };
  const placeId = body.place_id;
  const duration = body.duration_minutes;
  if (!placeId) return NextResponse.json({ error: 'place_id required' }, { status: 400 });
  if (!duration || !ALLOWED_DURATIONS.has(duration))
    return NextResponse.json({ error: 'duration_minutes must be 15/30/60/120' }, { status: 400 });

  const me = await getCharacterByUserId(supabase, user.id);
  if (!me) return NextResponse.json({ error: 'No character' }, { status: 400 });

  const service = createServiceClient();
  await regenSoulPoints(service, me);
  const afterSoul = (await getCharacterByUserId(supabase, user.id)) ?? me;
  await applyFoodManaRegen(service, afterSoul);
  const meFresh = (await getCharacterByUserId(supabase, user.id)) ?? afterSoul;
  const { data: placeRow } = await service
    .from('hunting_places')
    .select('*')
    .eq('id', placeId)
    .maybeSingle();
  if (!placeRow) return NextResponse.json({ error: 'Unknown hunting place' }, { status: 404 });

  const inventory = await getInventory(service, meFresh.id);

  try {
    const seed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
    const resolved = await runAndPersistHunt(service, meFresh, inventory, placeRow, duration, seed, {
      lootbagEnabled: body.lootbag_enabled === true,
    });
    return NextResponse.json(resolved);
  } catch (err) {
    const msg = (err as Error).message ?? 'Hunt failed';
    const status = msg.includes('Premium Account required') ? 403 : 500;
    console.error('hunt start failed', err);
    return NextResponse.json({ error: msg }, { status });
  }
}
