import { NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import {
  getCharacterByUserId,
  getInventory,
  type CharacterRow,
} from '@/lib/game/character-service';
import { resolveAndPersistBattle } from '@/lib/game/battle-service';

export async function POST() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const me = await getCharacterByUserId(supabase, user.id);
  if (!me) return NextResponse.json({ error: 'No character' }, { status: 400 });

  const myInventory = await getInventory(supabase, me.id);

  // Find an opponent: any other character within ±5 levels, prefer non-AI.
  const minLevel = Math.max(1, me.level - 5);
  const maxLevel = me.level + 5;

  const { data: candidates } = await supabase
    .from('characters')
    .select('*')
    .neq('user_id', me.user_id)
    .gte('level', minLevel)
    .lte('level', maxLevel)
    .limit(50);

  const pool = (candidates as CharacterRow[]) ?? [];
  const realPlayers = pool.filter((c) => !c.is_ai);
  const ai = pool.filter((c) => c.is_ai);
  let opponent: CharacterRow | undefined;
  if (realPlayers.length > 0) opponent = realPlayers[Math.floor(Math.random() * realPlayers.length)];
  else if (ai.length > 0) opponent = ai[Math.floor(Math.random() * ai.length)];

  if (!opponent) {
    return NextResponse.json({ error: 'No opponents currently available.' }, { status: 404 });
  }

  const service = createServiceClient();
  const opponentInventory = opponent.is_ai ? null : await getInventory(service, opponent.id);

  const resolved = await resolveAndPersistBattle(
    service,
    me,
    opponent,
    myInventory,
    opponentInventory,
  );

  return NextResponse.json(resolved);
}
