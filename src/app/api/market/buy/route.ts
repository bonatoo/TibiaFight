import { NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { getCharacterByUserId } from '@/lib/game/character-service';
import { buyListing } from '@/lib/game/market-service';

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

  const service = createServiceClient();
  const res = await buyListing(service, character.id, listingId);
  if ('error' in res) {
    const status = res.error.includes('gold') ? 400 : res.error.includes('own') ? 400 : 400;
    return NextResponse.json(res, { status });
  }
  return NextResponse.json({ ok: true });
}
