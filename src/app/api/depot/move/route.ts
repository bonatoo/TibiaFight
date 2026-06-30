import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getCharacterByUserId, getItems } from '@/lib/game/character-service';
import { moveToDepot, moveToInventory } from '@/lib/game/depot-service';
import { depotRowCap } from '@/lib/game/premium-limits';
import {
  isPremiumActiveAt,
  loadPremiumContext,
  loadProfilePremiumCommerce,
} from '@/lib/game/premium-service';

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const character = await getCharacterByUserId(supabase, user.id);
  if (!character) return NextResponse.json({ error: 'No character' }, { status: 400 });

  const body = (await req.json().catch(() => null)) as {
    direction?: 'to_depot' | 'to_inventory';
    quantity?: number;
    inventory_row_id?: string;
    depot_row_id?: string;
  } | null;

  const direction = body?.direction;
  const quantity = body?.quantity;
  if (!direction || quantity == null) {
    return NextResponse.json({ error: 'Missing direction or quantity' }, { status: 400 });
  }

  const items = await getItems(supabase);
  const itemById = new Map(items.map((i) => [i.id, i]));

  const now = new Date();
  const [{ entitlements }, profileCommerce] = await Promise.all([
    loadPremiumContext(supabase, user.id, now),
    loadProfilePremiumCommerce(supabase, user.id),
  ]);
  const premiumActive = isPremiumActiveAt(entitlements?.premium_expires_at ?? null, now);
  const depotCap = depotRowCap(premiumActive, profileCommerce.premium_depot_bonus_rows);

  if (direction === 'to_depot') {
    const rowId = body.inventory_row_id;
    if (!rowId) return NextResponse.json({ error: 'inventory_row_id required' }, { status: 400 });
    const res = await moveToDepot(supabase, character.id, rowId, quantity, itemById, depotCap);
    if ('error' in res) return NextResponse.json(res, { status: 400 });
    return NextResponse.json({ ok: true });
  }

  if (direction === 'to_inventory') {
    const rowId = body.depot_row_id;
    if (!rowId) return NextResponse.json({ error: 'depot_row_id required' }, { status: 400 });
    const res = await moveToInventory(supabase, character.id, rowId, quantity, itemById);
    if ('error' in res) return NextResponse.json(res, { status: 400 });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: 'Invalid direction' }, { status: 400 });
}
