import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getCharacterByUserId } from '@/lib/game/character-service';

/**
 * GET /api/arena/session/:id
 *
 * Returns the canonical battle session row. Both attacker and defender hit
 * this endpoint and replay the stored deterministic log on their own client
 * so the fight looks live on both screens. RLS makes sure only the two
 * combatants can read their session.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const me = await getCharacterByUserId(supabase, user.id);
  if (!me) return NextResponse.json({ error: 'No character' }, { status: 400 });

  const { data, error } = await supabase
    .from('battle_sessions')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  if (data.attacker_id !== me.id && data.defender_id !== me.id) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  return NextResponse.json({ session: data, viewer_id: me.id });
}
