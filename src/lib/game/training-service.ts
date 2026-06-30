import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  aggregateEquipment,
  type CharacterRow,
  type InventoryRow,
} from './character-service';
import {
  resolveTrainingSkill,
  simulateTraining,
  type TrainingSessionResult,
  type TrainingSnapshot,
} from '@/lib/tibia/training-simulator';
import { maxMana, type Vocation } from '@/lib/tibia/vocations';
import { skillTriesNeeded, type TrainableSkill } from '@/lib/tibia/formulas';

export function buildTrainingSnapshot(
  character: CharacterRow,
  inventory: InventoryRow[],
): TrainingSnapshot {
  const eq = aggregateEquipment(inventory);
  return {
    id: character.id,
    name: character.name,
    vocation: character.vocation,
    level: character.level,
    skills: character.skills,
    skillTries: character.skill_tries as Record<string, number>,
    weaponType: eq.weaponType,
    maxMana: maxMana(character.vocation as Vocation, character.level),
  };
}

export interface TrainingInfo {
  active_skill: TrainableSkill;
  skill_label: string;
  current_skill: number;
  current_tries: number;
  tries_needed: number;
  progress_pct: number;
  other_skills: {
    key: TrainableSkill;
    label: string;
    level: number;
    tries: number;
    needed: number;
    progress_pct: number;
  }[];
}

const SKILL_LABELS: Record<TrainableSkill, string> = {
  sword: 'Sword Fighting',
  axe: 'Axe Fighting',
  club: 'Club Fighting',
  fist: 'Fist Fighting',
  distance: 'Distance Fighting',
  shielding: 'Shielding',
  magic: 'Magic Level',
};

export function computeTrainingInfo(
  character: CharacterRow,
  inventory: InventoryRow[],
): TrainingInfo {
  const snap = buildTrainingSnapshot(character, inventory);
  const active = resolveTrainingSkill(snap);
  const currentTries = (character.skill_tries as Record<string, number>)[active] ?? 0;
  const needed = skillTriesNeeded(character.skills[active], active);

  const allTrainable: TrainableSkill[] = ['sword', 'axe', 'club', 'fist', 'distance', 'shielding', 'magic'];
  const others = allTrainable
    .filter((s) => s !== active)
    .map((s) => {
      const lvl = character.skills[s] ?? 10;
      const tries = (character.skill_tries as Record<string, number>)[s] ?? 0;
      const n = skillTriesNeeded(lvl, s);
      return {
        key: s,
        label: SKILL_LABELS[s],
        level: lvl,
        tries,
        needed: n,
        progress_pct: Math.min(100, Math.floor((tries / n) * 100)),
      };
    });

  return {
    active_skill: active,
    skill_label: SKILL_LABELS[active],
    current_skill: character.skills[active],
    current_tries: currentTries,
    tries_needed: needed,
    progress_pct: Math.min(100, Math.floor((currentTries / needed) * 100)),
    other_skills: others,
  };
}

export interface ResolvedTraining {
  result: TrainingSessionResult;
  session_id: string | null;
  /** Skill level snapshot after save — handy for the summary screen. */
  end_skill: number;
  /** Progress toward the *next* level post-training, in percent. */
  next_progress_pct: number;
}

/**
 * Runs one training session and persists new skill level + tries atomically,
 * plus logs a row in `training_sessions`.
 */
export async function runAndPersistTraining(
  service: SupabaseClient,
  character: CharacterRow,
  inventory: InventoryRow[],
  durationMinutes: number,
  seed: number = Date.now(),
): Promise<ResolvedTraining> {
  const snap = buildTrainingSnapshot(character, inventory);
  const result = simulateTraining({
    character: snap,
    durationMinutes,
    seed,
  });

  const nextSkills = { ...(character.skills as Record<string, number>) };
  const nextTries = { ...(character.skill_tries as Record<string, number>) };
  nextSkills[result.skill] = result.endSkill;
  nextTries[result.skill] = result.endTries;
  if (result.shielding) {
    nextSkills.shielding = result.shielding.endSkill;
    nextTries.shielding = result.shielding.endTries;
  }

  await service
    .from('characters')
    .update({
      skills: nextSkills,
      skill_tries: nextTries,
      updated_at: new Date().toISOString(),
    })
    .eq('id', character.id);

  const { data: sessionRow } = await service
    .from('training_sessions')
    .insert({
      character_id: character.id,
      skill_type: result.skill,
      duration_minutes: durationMinutes,
      tries_gained: result.triesGained,
      start_skill: result.startSkill,
      end_skill: result.endSkill,
    })
    .select('id')
    .maybeSingle();

  const needed = skillTriesNeeded(result.endSkill, result.skill);
  const pct = Math.min(100, Math.floor((result.endTries / needed) * 100));

  return {
    result,
    session_id: (sessionRow as { id: string } | null)?.id ?? null,
    end_skill: result.endSkill,
    next_progress_pct: pct,
  };
}
