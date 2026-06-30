import { NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { getCharacterByUserId, getInventory } from '@/lib/game/character-service';
import { runBossAttempt } from '@/lib/game/boss-service';

export async function POST() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  const me = await getCharacterByUserId(supabase, user.id);
  if (!me) return NextResponse.json({ error: 'No character' }, { status: 400 });
  const inventory = await getInventory(supabase, me.id);

  const service = createServiceClient();
  const seed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
  const result = await runBossAttempt(service, me, inventory, seed);
  if ('error' in result) return NextResponse.json(result, { status: 400 });
  return NextResponse.json(result);
}
