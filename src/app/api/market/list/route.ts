import { NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { getCharacterByUserId, getItems } from '@/lib/game/character-service';
import { createListing } from '@/lib/game/market-service';

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const character = await getCharacterByUserId(supabase, user.id);
  if (!character) return NextResponse.json({ error: 'No character' }, { status: 400 });

  const body = (await req.json().catch(() => null)) as {
    from?: 'inventory' | 'depot';
    row_id?: string;
    quantity?: number;
    price_gold?: number;
  } | null;

  if (!body?.from || !body.row_id) {
    return NextResponse.json({ error: 'from and row_id required' }, { status: 400 });
  }

  const items = await getItems(supabase);
  const itemMap = new Map(items.map((i) => [i.id, i]));
  const service = createServiceClient();

  const res = await createListing(service, character.id, {
    from: body.from,
    row_id: body.row_id,
    quantity: body.quantity ?? 1,
    price_gold: body.price_gold ?? 1,
  }, itemMap);

  if ('error' in res) return NextResponse.json(res, { status: 400 });
  return NextResponse.json(res);
}
