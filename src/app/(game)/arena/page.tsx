import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getCharacterByUserId } from '@/lib/game/character-service';
import type { Vocation } from '@/lib/tibia/vocations';
import { isPremiumActiveAt, loadPremiumContext } from '@/lib/game/premium-service';
import { ArenaClient, type BattleHistoryItem } from './arena-client';

export default async function ArenaPage({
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

  // Load up to 40 most recent battles involving this character so the
  // History sub-tab can render without an extra round-trip.
  const { data: logs } = await supabase
    .from('battle_logs')
    .select(
      'id, attacker_id, defender_id, winner_id, xp_attacker, xp_defender, gold_attacker, created_at, attacker:characters!battle_logs_attacker_id_fkey(name,vocation,level), defender:characters!battle_logs_defender_id_fkey(name,vocation,level)',
    )
    .or(`attacker_id.eq.${character.id},defender_id.eq.${character.id}`)
    .order('created_at', { ascending: false })
    .limit(40);

  const history = ((logs as unknown as BattleHistoryItem[]) ?? []).map((log) => ({
    ...log,
    attacker: log.attacker as { name: string; vocation: Vocation; level: number } | undefined,
    defender: log.defender as { name: string; vocation: Vocation; level: number } | undefined,
  }));

  const now = new Date();
  const { entitlements } = await loadPremiumContext(supabase, user.id, now);
  const premiumActive = isPremiumActiveAt(entitlements?.premium_expires_at ?? null, now);

  const sp = (await searchParams) ?? {};
  const initialTab: 'arena' | 'history' = sp.tab === 'history' ? 'history' : 'arena';

  return (
    <ArenaClient character={character} history={history} initialTab={initialTab} premiumActive={premiumActive} />
  );
}
