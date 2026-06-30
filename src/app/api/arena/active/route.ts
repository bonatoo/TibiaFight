import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getCharacterByUserId } from '@/lib/game/character-service';

/**
 * GET /api/arena/active
 *
 * Used by clients (especially the defender, who didn't initiate the fight)
 * to discover any battle session involving them that started in the last
 * 60 seconds. Returns the newest unseen session id so the UI can drop them
 * straight into the live battle replay.
 */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const me = await getCharacterByUserId(supabase, user.id);
  if (!me) return NextResponse.json({ error: 'No character' }, { status: 400 });

  const since = new Date(Date.now() - 60_000).toISOString();
  const { data } = await supabase
    .from('battle_sessions')
    .select('id, attacker_id, defender_id, created_at')
    .or(`attacker_id.eq.${me.id},defender_id.eq.${me.id}`)
    .gte('created_at', since)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!data) return NextResponse.json({ session_id: null });
  return NextResponse.json({
    session_id: data.id,
    is_attacker: data.attacker_id === me.id,
  });
}
