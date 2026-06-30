/**
 * Tibia damage / skill formulas (close approximations of the official ones).
 */

import type { Vocation } from './vocations';
import { VOCATIONS } from './vocations';

export type AttackMode = 'offensive' | 'balanced' | 'defensive';

/** Attack-mode multiplier on offensive damage. */
export function attackFactor(mode: AttackMode): number {
  switch (mode) {
    case 'offensive':
      return 1;
    case 'balanced':
      return 0.85;
    case 'defensive':
      return 0.7;
  }
}

/** Defensive-mode multiplier on shielding/defence. */
export function defenseFactor(mode: AttackMode): number {
  switch (mode) {
    case 'offensive':
      return 1;
    case 'balanced':
      return 1.6; // bumped 1.5 → 1.6 to make shielding actually matter
    case 'defensive':
      return 2;
  }
}

/**
 * Maximum melee/distance damage.
 * Tibia 8.1+ formula (canonical):
 *   max = 0.092 * factor * weaponAtk * (skill + 4) + level / 5
 *
 * Coefficient bumped 0.085 → 0.092 to give melee classes the punch the
 * sim showed they were missing without rewriting the formula shape.
 */
const MELEE_FACTOR = 0.09;

export function meleeMaxDamage(
  weaponAtk: number,
  skill: number,
  level: number,
  mode: AttackMode,
): number {
  const f = attackFactor(mode);
  return Math.max(1, Math.floor(MELEE_FACTOR * f * weaponAtk * (skill + 4) + level / 5));
}

/**
 * Magic-damage incoming multiplier per vocation. Models heavy-armor
 * resistance vs raw cloth: knights shrug off ~18% of incoming spell damage,
 * paladins ~10%, mages take it raw.
 */
export function magicResistMul(v: Vocation): number {
  switch (v) {
    case 'knight':
      return 0.72; // -28% incoming spell damage, heavy plate flavour
    case 'paladin':
      return 0.88; // -12%
    case 'sorcerer':
    case 'druid':
      return 1.0;
  }
}

export function meleeMinDamage(level: number): number {
  return Math.max(0, Math.floor(level / 5));
}

/** Roll a damage value uniformly between min and max. */
export function rollDamage(min: number, max: number, rng: () => number = Math.random): number {
  if (max <= min) return Math.max(0, max);
  return min + Math.floor(rng() * (max - min + 1));
}

/**
 * Total armor reduction (Tibia random model):
 *   actualArmor = floor(armor / 2) + random(0, ceil(armor / 2))
 */
export function rollArmorReduction(armor: number, rng: () => number = Math.random): number {
  if (armor <= 0) return 0;
  const half = Math.floor(armor / 2);
  return half + Math.floor(rng() * (Math.ceil(armor / 2) + 1));
}

/**
 * Block test using shielding skill + shield defense.
 *   defenceValue = (shieldDef + 4) * shieldingSkill * factor / 100
 * If a uniform roll lands below defenceValue, the hit is blocked entirely.
 */
export function tryBlock(
  shieldDef: number,
  shielding: number,
  level: number,
  mode: AttackMode,
  incoming: number,
  rng: () => number = Math.random,
): { blocked: boolean; reduced: number } {
  if (shieldDef <= 0 && shielding <= 0) return { blocked: false, reduced: incoming };
  const f = defenseFactor(mode);
  const defenceValue = ((shieldDef + 4) * shielding * f) / 100 + level / 4;
  const reduction = Math.floor(defenceValue * (0.4 + rng() * 0.5));
  const reduced = Math.max(0, incoming - reduction);
  if (reduced <= 0) return { blocked: true, reduced: 0 };
  return { blocked: false, reduced };
}

/**
 * Critical hit: ~5% chance for 1.5x damage.
 * (Tibia critical system tied to the Crit imbuement; we simplify to a flat chance.)
 */
export function rollCritical(damage: number, rng: () => number = Math.random): { dmg: number; crit: boolean } {
  if (rng() < 0.05) return { dmg: Math.floor(damage * 1.5), crit: true };
  return { dmg: damage, crit: false };
}

/**
 * Spell damage / heal amount.
 * amount = base + magicLevel * mlMul + (level/5) * lvlMul + random(0, variance)
 */
export function spellAmount(
  formula: { base: number; mlMul: number; lvlMul: number; variance: number },
  magicLevel: number,
  level: number,
  rng: () => number = Math.random,
): number {
  const flat = formula.base + magicLevel * formula.mlMul + (level / 5) * formula.lvlMul;
  return Math.max(1, Math.floor(flat + rng() * formula.variance));
}

/**
 * Skill advancement.
 *
 * Real Tibia: each "successful hit" counts as one try; tries needed to reach
 * skill X+1 from X = base * factor^(X - 10).
 */
const BASE_TRIES_MELEE = 50;
const BASE_TRIES_MAGIC = 1600;
const BASE_TRIES_DISTANCE = 25;
const BASE_TRIES_SHIELDING = 100;

export function triesToAdvance(skillType: keyof typeof VOCATIONS.knight.skillFactors, vocation: Vocation, currentSkill: number): number {
  const factor = VOCATIONS[vocation].skillFactors[skillType];
  let baseTries: number;
  switch (skillType) {
    case 'magic':
      baseTries = BASE_TRIES_MAGIC;
      break;
    case 'distance':
      baseTries = BASE_TRIES_DISTANCE;
      break;
    case 'shielding':
      baseTries = BASE_TRIES_SHIELDING;
      break;
    default:
      baseTries = BASE_TRIES_MELEE;
  }
  const baseLevel = skillType === 'magic' ? 0 : 10;
  const exp = Math.max(0, currentSkill - baseLevel);
  return Math.ceil(baseTries * Math.pow(factor, exp));
}

/**
 * Simplified Tibia 7.4-style skill advancement curve, exposed to the
 * training UI so it can show "X% to next level" without replicating the
 * full vocation-factor math the combat engine uses.
 *
 *   melee / distance:  (skill - 10)^2 * 0.5 + 50
 *   magic level:        skill^2       * 0.5 + 30
 *
 * Numbers are intentionally softer than real Tibia — this is a
 * Bitefight-style companion, not a decade-long grind.
 */
export type TrainableSkill =
  | 'sword'
  | 'axe'
  | 'club'
  | 'fist'
  | 'distance'
  | 'shielding'
  | 'magic';

/**
 * Weapon skills that train Shielding in parallel (Tibia 7.4 flavour: any
 * sword/axe/club swing or distance shot trains Shielding at the same rate).
 * Fist and magic do NOT train Shielding.
 */
export const SHIELDING_PARALLEL_SKILLS: ReadonlySet<TrainableSkill> = new Set([
  'sword',
  'axe',
  'club',
  'distance',
]);

export function skillTriesNeeded(skill: number, type: TrainableSkill): number {
  if (type === 'magic') {
    return Math.max(30, Math.floor(skill * skill * 0.5 + 30));
  }
  const s = Math.max(10, skill);
  return Math.max(50, Math.floor((s - 10) * (s - 10) * 0.5 + 50));
}

/** Element-based damage modifier (for now: neutral, 1x). Hook for future resistance system. */
export function elementMultiplier(): number {
  return 1;
}

/** Win/loss XP awarding scaled vs opponent level (Bitefight inspired). */
export function arenaXpAward(winner: { level: number }, loser: { level: number }): { winnerXp: number; loserXp: number; gold: number } {
  const ratio = (loser.level + 5) / (winner.level + 5);
  const winnerXp = Math.max(20, Math.floor(40 * winner.level * ratio));
  const loserXp = Math.max(5, Math.floor(8 * loser.level * (1 / Math.max(0.5, ratio))));
  const gold = Math.max(5, Math.floor(15 + winner.level * 4 * ratio));
  return { winnerXp, loserXp, gold };
}
