import { NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { getCharacterByUserId } from '@/lib/game/character-service';
import { getBossInfo } from '@/lib/game/boss-service';

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  const me = await getCharacterByUserId(supabase, user.id);
  if (!me) return NextResponse.json({ error: 'No character' }, { status: 400 });

  const service = createServiceClient();
  const info = await getBossInfo(service, me);
  return NextResponse.json({
    me: { id: me.id, name: me.name, level: me.level, vocation: me.vocation },
    ...info,
  });
}
