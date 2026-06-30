import { NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { getCharacterByUserId, getItems } from '@/lib/game/character-service';
import { cancelListing } from '@/lib/game/market-service';

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const character = await getCharacterByUserId(supabase, user.id);
  if (!character) return NextResponse.json({ error: 'No character' }, { status: 400 });

  const body = (await req.json().catch(() => null)) as { listing_id?: string } | null;
  const listingId = body?.listing_id;
  if (!listingId) return NextResponse.json({ error: 'listing_id required' }, { status: 400 });

  const items = await getItems(supabase);
  const itemMap = new Map(items.map((i) => [i.id, i]));
  const service = createServiceClient();

  const res = await cancelListing(service, character.id, listingId, itemMap);
  if ('error' in res) return NextResponse.json(res, { status: 400 });
  return NextResponse.json({ ok: true });
}
