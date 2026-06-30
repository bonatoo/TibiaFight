import { NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { getCharacterByUserId } from '@/lib/game/character-service';
import { claimReward } from '@/lib/game/boss-service';

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  const me = await getCharacterByUserId(supabase, user.id);
  if (!me) return NextResponse.json({ error: 'No character' }, { status: 400 });

  const body = (await req.json().catch(() => ({}))) as { reward_id?: string };
  if (!body.reward_id) return NextResponse.json({ error: 'reward_id required' }, { status: 400 });

  const service = createServiceClient();
  const res = await claimReward(service, me, body.reward_id);
  if ('error' in res) return NextResponse.json(res, { status: 400 });
  return NextResponse.json(res);
}
