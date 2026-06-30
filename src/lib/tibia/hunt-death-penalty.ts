/**
 * Hunt-only death penalty (PvE). Arena untouched.
 *
 * XP: exactly floor(10% of total current experience) removed; can drop to 0 XP.
 *
 * Skills: soft penalty — at most 1–2 levels per death (ceil(level×1%), cap 2),
 * with a hard level floor of 10. Skills already at or below 10 do not lose
 * levels or tries.
 */

import type { Vocation } from './vocations';

/** Exactly 10% — XP loss uses floor(total × rate). */
export const HUNT_DEATH_XP_LOSS_RATE = 0.1;

/**
 * When skill level does *not* drop, this fraction of stored tries is removed.
 */
export const HUNT_DEATH_SKILL_TRY_LOSS_RATE = 0.02;

/** Level loss uses ceil(level × this), then clamped to HUNT_DEATH_SKILL_LEVEL_LOSS_MAX. */
export const HUNT_DEATH_SKILL_LEVEL_LOSS_PCT = 0.01;

/** Never lose more than this many skill levels in one hunt death. */
export const HUNT_DEATH_SKILL_LEVEL_LOSS_MAX = 2;

/** Skill levels at or below this value are protected from hunt death skill loss. */
export const HUNT_DEATH_SKILL_LEVEL_FLOOR = 10;

/** @deprecated Old 0.9 multiplier — use huntDeathSkillLevelLoss / huntDeathNewSkillLevel. */
export const HUNT_DEATH_SKILL_LEVEL_RETAIN = 0.9;

/** Skills affected (melee weapon skills + fist + distance + shielding + magic). */
export const HUNT_DEATH_COMBAT_SKILL_KEYS = [
  'fist',
  'sword',
  'axe',
  'club',
  'distance',
  'shielding',
  'magic',
] as const;

export type HuntDeathCombatSkillKey = (typeof HUNT_DEATH_COMBAT_SKILL_KEYS)[number];

/**
 * How many whole skill levels are lost on hunt death (before min-level clamp).
 * Level ≤ HUNT_DEATH_SKILL_LEVEL_FLOOR: no loss.
 */
export function huntDeathSkillLevelLoss(levelBefore: number): number {
  if (levelBefore <= HUNT_DEATH_SKILL_LEVEL_FLOOR) return 0;
  return Math.min(
    HUNT_DEATH_SKILL_LEVEL_LOSS_MAX,
    Math.max(1, Math.ceil(levelBefore * HUNT_DEATH_SKILL_LEVEL_LOSS_PCT)),
  );
}

/** New skill level after hunt death. Existing sub-10 skills remain unchanged. */
export function huntDeathNewSkillLevel(currentLevel: number, skillKey: HuntDeathCombatSkillKey): number {
  void skillKey;
  if (currentLevel <= HUNT_DEATH_SKILL_LEVEL_FLOOR) return currentLevel;
  const loss = huntDeathSkillLevelLoss(currentLevel);
  return Math.max(HUNT_DEATH_SKILL_LEVEL_FLOOR, currentLevel - loss);
}

/**
 * @param totalXpAtDeath — DB experience + hunt kill XP before death (session unrewarded).
 */
export function computeExperienceAfterHuntDeath(totalXpAtDeath: number): {
  newExperience: number;
  experienceLost: number;
} {
  const rawLoss = Math.floor(totalXpAtDeath * HUNT_DEATH_XP_LOSS_RATE);
  const newExperience = Math.max(0, totalXpAtDeath - rawLoss);
  return { newExperience, experienceLost: totalXpAtDeath - newExperience };
}

export interface HuntDeathSkillChange {
  skill: HuntDeathCombatSkillKey;
  levelBefore: number;
  levelAfter: number;
  triesBefore: number;
  triesAfter: number;
  /** levelBefore − levelAfter */
  levelsLost: number;
}

/**
 * @param _vocation — kept for call-site stability; level loss does not use vocation tables.
 */
export function applyHuntDeathSkillPenalty(
  _vocation: Vocation,
  skills: Record<string, number>,
  skillTries: Record<string, number>,
): {
  skills: Record<string, number>;
  skill_tries: Record<string, number>;
  changes: HuntDeathSkillChange[];
} {
  const newSkills = { ...skills };
  const newTries = { ...skillTries };
  const changes: HuntDeathSkillChange[] = [];

  for (const key of HUNT_DEATH_COMBAT_SKILL_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(newSkills, key)) continue;
    const levelBefore = Number(newSkills[key]);
    const triesBefore = Number(newTries[key] ?? 0);
    const levelAfter = huntDeathNewSkillLevel(levelBefore, key);
    const levelDropped = levelAfter !== levelBefore;
    const floorProtected = levelBefore <= HUNT_DEATH_SKILL_LEVEL_FLOOR;
    let triesAfter = triesBefore;
    if (levelDropped) {
      triesAfter = 0;
    } else if (!floorProtected) {
      triesAfter = Math.max(0, Math.floor(triesBefore * (1 - HUNT_DEATH_SKILL_TRY_LOSS_RATE)));
    }

    newSkills[key] = levelAfter;
    newTries[key] = triesAfter;

    if (levelBefore !== levelAfter || triesBefore !== triesAfter) {
      changes.push({
        skill: key,
        levelBefore,
        levelAfter,
        triesBefore,
        triesAfter,
        levelsLost: levelBefore - levelAfter,
      });
    }
  }

  return { skills: newSkills, skill_tries: newTries, changes };
}
