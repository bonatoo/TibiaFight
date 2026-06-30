import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getCharacterByUserId, getInventory } from '@/lib/game/character-service';
import { computeTrainingInfo } from '@/lib/game/training-service';

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const me = await getCharacterByUserId(supabase, user.id);
  if (!me) return NextResponse.json({ error: 'No character' }, { status: 400 });

  const inventory = await getInventory(supabase, me.id);
  const info = computeTrainingInfo(me, inventory);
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
