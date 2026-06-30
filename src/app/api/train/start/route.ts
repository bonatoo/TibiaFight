import { NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { getCharacterByUserId, getInventory } from '@/lib/game/character-service';
import { runAndPersistTraining } from '@/lib/game/training-service';

// 4-hour safety cap on single session to discourage offline abuse.
const ALLOWED_DURATIONS = new Set([15, 30, 60, 120, 240]);

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as { duration_minutes?: number };
  const duration = body.duration_minutes;
  if (!duration || !ALLOWED_DURATIONS.has(duration)) {
    return NextResponse.json(
      { error: 'duration_minutes must be 15/30/60/120/240' },
      { status: 400 },
    );
  }

  const me = await getCharacterByUserId(supabase, user.id);
  if (!me) return NextResponse.json({ error: 'No character' }, { status: 400 });
  const inventory = await getInventory(supabase, me.id);

  try {
    const service = createServiceClient();
    const seed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
    const resolved = await runAndPersistTraining(service, me, inventory, duration, seed);
    return NextResponse.json(resolved);
  } catch (err) {
    console.error('training failed', err);
    return NextResponse.json(
      { error: (err as Error).message ?? 'Training failed' },
      { status: 500 },
    );
  }
}
