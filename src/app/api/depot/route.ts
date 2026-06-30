import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getCharacterByUserId, getInventory } from '@/lib/game/character-service';
import { countDepotRows, getDepot } from '@/lib/game/depot-service';
import { depotRowCap } from '@/lib/game/premium-limits';
import { isPremiumActiveAt, loadPremiumContext, loadProfilePremiumCommerce } from '@/lib/game/premium-service';

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const character = await getCharacterByUserId(supabase, user.id);
  if (!character) return NextResponse.json({ error: 'No character' }, { status: 400 });

  const now = new Date();
  const [{ entitlements }, profileCommerce] = await Promise.all([
    loadPremiumContext(supabase, user.id, now),
    loadProfilePremiumCommerce(supabase, user.id),
  ]);
  const premiumActive = isPremiumActiveAt(entitlements?.premium_expires_at ?? null, now);
  const depotMaxRows = depotRowCap(premiumActive, profileCommerce.premium_depot_bonus_rows);

  const [depot, inventory, depotRowCount] = await Promise.all([
    getDepot(supabase, character.id),
    getInventory(supabase, character.id),
    countDepotRows(supabase, character.id),
  ]);

  return NextResponse.json({
    character: { id: character.id, name: character.name, gold: character.gold },
    depot,
    inventory,
    depotRowCount,
    depotMaxRows,
  });
}
