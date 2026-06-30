import { redirect } from 'next/navigation';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { getCharacterByUserId, getInventory, regenSoulPoints } from '@/lib/game/character-service';
import { computeRuneInfo } from '@/lib/game/rune-service';
import { applyFoodManaRegen } from '@/lib/game/food-mana-service';
import { RunesClient } from './runes-client';

export default async function RunesPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const character = await getCharacterByUserId(supabase, user.id);
  if (!character) redirect('/create');
  const service = createServiceClient();
  await regenSoulPoints(service, character);
  const afterSoul = (await getCharacterByUserId(supabase, user.id)) ?? character;
  await applyFoodManaRegen(service, afterSoul);
  const fresh = (await getCharacterByUserId(supabase, user.id)) ?? afterSoul;
  const inventory = await getInventory(supabase, character.id);
  const info = computeRuneInfo(fresh, inventory);
  return <RunesClient initialInfo={info} />;
}
