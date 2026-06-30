import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getCharacterByUserId, getInventory } from '@/lib/game/character-service';
import { countDepotRows, getDepot } from '@/lib/game/depot-service';
import { listMarketListings, listMyListings } from '@/lib/game/market-service';
import { depotRowCap } from '@/lib/game/premium-limits';
import { isPremiumActiveAt, loadPremiumContext, loadProfilePremiumCommerce } from '@/lib/game/premium-service';
import { DepotPageClient } from './depot-page-client';

export default async function DepotPage({
  searchParams,
}: {
  searchParams?: Promise<{ tab?: string }>;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const character = await getCharacterByUserId(supabase, user.id);
  if (!character) redirect('/create');

  const initial = await Promise.all([
    getDepot(supabase, character.id),
    getInventory(supabase, character.id),
    listMarketListings(supabase, { limit: 40, offset: 0 }),
    listMyListings(supabase, character.id),
    countDepotRows(supabase, character.id),
  ])
    .then(([depot, inventory, listed, mine, depotRowCount]) => ({
      depot,
      inventory,
      listed,
      mine,
      depotRowCount,
      error: listed.error,
    }))
    .catch(() => ({
      depot: [],
      inventory: [],
      listed: { rows: [], total: 0 },
      mine: [],
      depotRowCount: 0,
      error: 'Market could not load right now.',
    }));

  const now = new Date();
  const [{ entitlements }, profileCommerce] = await Promise.all([
    loadPremiumContext(supabase, user.id, now),
    loadProfilePremiumCommerce(supabase, user.id),
  ]);
  const premiumActive = isPremiumActiveAt(entitlements?.premium_expires_at ?? null, now);
  const depotMaxRows = depotRowCap(premiumActive, profileCommerce.premium_depot_bonus_rows);

  const sp = (await searchParams) ?? {};
  const initialTab = sp.tab === 'market' ? 'market' : 'depot';
  const characterSummary = { id: character.id, name: character.name, gold: character.gold };

  return (
    <DepotPageClient
      initialTab={initialTab}
      depotInitial={{
        character: characterSummary,
        depot: initial.depot,
        inventory: initial.inventory,
        depotRowCount: initial.depotRowCount,
        depotMaxRows,
      }}
      marketInitial={{
        character: characterSummary,
        listings: initial.listed.rows,
        total: initial.listed.total,
        mine: initial.mine,
        depot: initial.depot,
        inventory: initial.inventory,
        error: initial.error,
      }}
    />
  );
}
