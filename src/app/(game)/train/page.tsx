import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getCharacterByUserId, getInventory } from '@/lib/game/character-service';
import { computeTrainingInfo } from '@/lib/game/training-service';
import { TrainClient } from './train-client';

export default async function TrainPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const character = await getCharacterByUserId(supabase, user.id);
  if (!character) redirect('/create');
  const inventory = await getInventory(supabase, character.id);
  const info = computeTrainingInfo(character, inventory);
  return <TrainClient character={character} info={info} />;
}
