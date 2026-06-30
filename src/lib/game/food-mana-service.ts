import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { maxMana } from '@/lib/tibia/vocations';
import type { CharacterRow } from './character-service';

/** How long eating food extends mana regen (seconds). */
export const FOOD_MANA_REGEN_DURATION_SEC = 75;
/** MP gained per second while the buff is active. */
export const FOOD_MANA_REGEN_PER_SEC = 2;

/**
 * Applies passive mana from food eaten anywhere in the game. Idempotent per wall-clock time.
 */
export async function applyFoodManaRegen(
  service: SupabaseClient,
  character: CharacterRow,
  now: Date = new Date(),
): Promise<CharacterRow> {
  const until = character.food_mana_regen_until;
  const rate = character.food_mana_regen_per_sec;
  if (!until || !rate || rate <= 0) return character;

  const untilT = new Date(until).getTime();
  const nowT = now.getTime();
  const lastT = new Date(character.last_food_mana_tick_at ?? character.updated_at ?? now.toISOString()).getTime();
  const maxMp = maxMana(character.vocation, character.level);

  const end = Math.min(nowT, untilT);
  const deltaSec = Math.max(0, (end - lastT) / 1000);
  if (deltaSec <= 0) return character;

  const gain = Math.floor(deltaSec * rate);
  const newMana = Math.min(maxMp, character.mana_current + gain);
  const expired = nowT >= untilT;

  if (expired) {
    await service
      .from('characters')
      .update({
        mana_current: newMana,
        food_mana_regen_until: null,
        food_mana_regen_per_sec: null,
        last_food_mana_tick_at: null,
        updated_at: now.toISOString(),
      })
      .eq('id', character.id);
    return {
      ...character,
      mana_current: newMana,
      food_mana_regen_until: null,
      food_mana_regen_per_sec: null,
      last_food_mana_tick_at: null,
    };
  }

  await service
    .from('characters')
    .update({
      mana_current: newMana,
      last_food_mana_tick_at: new Date(end).toISOString(),
      updated_at: now.toISOString(),
    })
    .eq('id', character.id);

  return {
    ...character,
    mana_current: newMana,
    last_food_mana_tick_at: new Date(end).toISOString(),
  };
}
