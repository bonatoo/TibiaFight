import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getCharacterByUserId, getInventory } from '@/lib/game/character-service';
import { getDepot } from '@/lib/game/depot-service';
import { listMarketListings, listMyListings } from '@/lib/game/market-service';

export async function GET(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const character = await getCharacterByUserId(supabase, user.id);
  if (!character) return NextResponse.json({ error: 'No character' }, { status: 400 });

  const { searchParams } = new URL(req.url);
  const q = searchParams.get('q') ?? undefined;
  const type = searchParams.get('type') ?? undefined;
  const offset = Number(searchParams.get('offset') ?? '0');
  const limit = Number(searchParams.get('limit') ?? '50');

  const [depot, inventory, listed, mine] = await Promise.all([
    getDepot(supabase, character.id),
    getInventory(supabase, character.id),
    listMarketListings(supabase, {
      q,
      type,
      offset: Number.isFinite(offset) ? offset : 0,
      limit: Number.isFinite(limit) ? limit : 50,
    }),
    listMyListings(supabase, character.id),
  ]).catch(() => [[], [], { rows: [], total: 0, error: 'Could not load market listings.' }, []] as const);

  if (listed.error) {
    return NextResponse.json({ error: listed.error }, { status: 500 });
  }

  return NextResponse.json({
    character: { id: character.id, name: character.name, gold: character.gold },
    listings: listed.rows,
    total: listed.total,
    mine,
    depot,
    inventory,
  });
}
