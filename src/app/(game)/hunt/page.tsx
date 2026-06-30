import { redirect } from 'next/navigation';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { getCharacterByUserId, getInventory } from '@/lib/game/character-service';
import { buildHuntCharacterSnapshot, listHuntingPlaces } from '@/lib/game/hunting-service';
import { getBossInfo } from '@/lib/game/boss-service';
import { isPremiumActiveAt, loadPremiumContext } from '@/lib/game/premium-service';
import { HuntPageClient } from './hunt-page-client';

/**
 * /hunt is the unified PvE page. It hosts two sub-modes:
 *   - "Hunting"    — classic creature hunting grounds.
 *   - "World Boss" — biweekly boss raid (formerly /boss).
 * Both data sets are fetched server-side so the toggle is instant.
 */
export default async function HuntPage({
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

  const [places, inventory] = await Promise.all([
    listHuntingPlaces(supabase),
    getInventory(supabase, character.id),
  ]);
  const huntCharacter = buildHuntCharacterSnapshot(character, inventory);
  const service = createServiceClient();
  const bossInfo = await getBossInfo(service, character);

  const now = new Date();
  const { entitlements } = await loadPremiumContext(supabase, user.id, now);
  const premiumActive = isPremiumActiveAt(entitlements?.premium_expires_at ?? null, now);

  const sp = (await searchParams) ?? {};
  const initialTab: 'hunting' | 'boss' = sp.tab === 'boss' ? 'boss' : 'hunting';

  return (
    <HuntPageClient
      character={character}
      huntCharacter={huntCharacter}
      places={places}
      bossInfo={bossInfo}
      initialTab={initialTab}
      premiumActive={premiumActive}
    />
  );
}
