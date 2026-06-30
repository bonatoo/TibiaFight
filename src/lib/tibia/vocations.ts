/**
 * Authentic Tibia 7.4 vocation data.
 *
 * Sources: tibia.fandom.com (HP/MP/Cap progression, skill multipliers).
 *
 * All characters spawn at level 8 with a fixed 185 HP / 35 mana / 470 cap
 * anchor (see STARTING_LEVEL / BASE_HP_AT_L8). Only gains above level 8
 * differ per vocation:
 *   knight   +15 HP  +5 mana
 *   paladin  +10 HP +10 mana
 *   sorcerer  +5 HP +15 mana
 *   druid     +5 HP +15 mana
 */

export type Vocation = 'knight' | 'paladin' | 'sorcerer' | 'druid';

export interface VocationDefinition {
  id: Vocation;
  name: string;
  emoji: string;
  color: string;
  description: string;
  hpPerLevel: number;
  mpPerLevel: number;
  capPerLevel: number;
  skillFactors: Record<
    'fist' | 'sword' | 'axe' | 'club' | 'distance' | 'shielding' | 'magic',
    number
  >;
  preferredWeaponType: string;
  combatStyle: string;
  startingItems: string[];
  startingSkills: Record<
    'fist' | 'sword' | 'axe' | 'club' | 'distance' | 'shielding' | 'magic',
    number
  >;
}

export const VOCATIONS: Record<Vocation, VocationDefinition> = {
  knight: {
    id: 'knight',
    name: 'Knight',
    emoji: '🛡️',
    color: 'text-amber-300',
    description:
      'Frontline warrior. Massive HP, heavy melee damage, passive shield blocking. Magic is almost useless.',
    hpPerLevel: 15,
    mpPerLevel: 5,
    capPerLevel: 25,
    skillFactors: {
      fist: 1.1,
      sword: 1.1,
      axe: 1.1,
      club: 1.1,
      distance: 1.4,
      shielding: 1.1,
      magic: 3.0,
    },
    preferredWeaponType: 'sword',
    combatStyle: 'melee_tank',
    startingItems: ['short_sword', 'wooden_shield', 'leather_armor', 'leather_legs', 'leather_boots'],
    startingSkills: {
      fist: 10,
      sword: 12,
      axe: 10,
      club: 10,
      distance: 10,
      shielding: 12,
      magic: 0,
    },
  },
  paladin: {
    id: 'paladin',
    name: 'Paladin',
    emoji: '🏹',
    color: 'text-emerald-300',
    description:
      'Hybrid hunter. Throws spears from range, heals himself with holy magic, decent shielding.',
    hpPerLevel: 10,
    mpPerLevel: 10,
    capPerLevel: 20,
    skillFactors: {
      fist: 1.2,
      sword: 1.2,
      axe: 1.2,
      club: 1.2,
      distance: 1.1,
      shielding: 1.1,
      magic: 1.4,
    },
    preferredWeaponType: 'distance',
    combatStyle: 'ranged_balanced',
    startingItems: ['spear', 'wooden_shield', 'leather_armor', 'leather_legs', 'leather_boots'],
    startingSkills: {
      fist: 10,
      sword: 10,
      axe: 10,
      club: 10,
      distance: 12,
      shielding: 10,
      magic: 2,
    },
  },
  sorcerer: {
    id: 'sorcerer',
    name: 'Sorcerer',
    emoji: '🔥',
    color: 'text-red-300',
    description:
      'Glass cannon mage. Devastating fire, energy and death magic. Tiny HP pool, huge mana pool.',
    hpPerLevel: 5,
    mpPerLevel: 15,
    capPerLevel: 10,
    skillFactors: {
      fist: 1.5,
      sword: 2.0,
      axe: 2.0,
      club: 2.0,
      distance: 2.0,
      shielding: 1.5,
      magic: 1.1,
    },
    preferredWeaponType: 'wand',
    combatStyle: 'glass_cannon',
    startingItems: ['wand_of_vortex', 'spellbook', 'mages_robe', 'leather_legs', 'leather_boots'],
    startingSkills: {
      fist: 10,
      sword: 10,
      axe: 10,
      club: 10,
      distance: 10,
      shielding: 8,
      magic: 8,
    },
  },
  druid: {
    id: 'druid',
    name: 'Druid',
    emoji: '🌿',
    color: 'text-lime-300',
    description:
      'Nature caster. Earth, ice and powerful healing spells. Mirror to the sorcerer with more sustain.',
    hpPerLevel: 5,
    mpPerLevel: 15,
    capPerLevel: 10,
    skillFactors: {
      fist: 1.5,
      sword: 1.8,
      axe: 1.8,
      club: 1.8,
      distance: 1.8,
      shielding: 1.5,
      magic: 1.1,
    },
    preferredWeaponType: 'rod',
    combatStyle: 'support_caster',
    startingItems: ['snakebite_rod', 'spellbook', 'mages_robe', 'leather_legs', 'leather_boots'],
    startingSkills: {
      fist: 10,
      sword: 10,
      axe: 10,
      club: 10,
      distance: 10,
      shielding: 8,
      magic: 8,
    },
  },
};

export const STARTING_LEVEL = 8;
export const STARTING_EXPERIENCE = 4200; // exp_for_level(8)

export const BASE_HP_AT_L8 = 185;
export const BASE_MP_AT_L8 = 35;
/** 400 + 7 * 10 (7.4-ish starting cap) */
export const BASE_CAP_AT_L8 = 470;

export const BASE_HP = BASE_HP_AT_L8;
export const BASE_MP = BASE_MP_AT_L8;
export const BASE_CAP = BASE_CAP_AT_L8;

export function maxHp(vocation: Vocation, level: number): number {
  const v = VOCATIONS[vocation];
  const L = Math.max(STARTING_LEVEL, level);
  return BASE_HP_AT_L8 + (L - STARTING_LEVEL) * v.hpPerLevel;
}

export function maxMana(vocation: Vocation, level: number): number {
  const v = VOCATIONS[vocation];
  const L = Math.max(STARTING_LEVEL, level);
  return BASE_MP_AT_L8 + (L - STARTING_LEVEL) * v.mpPerLevel;
}

export function maxCap(vocation: Vocation, level: number): number {
  const v = VOCATIONS[vocation];
  const L = Math.max(STARTING_LEVEL, level);
  return BASE_CAP_AT_L8 + (L - STARTING_LEVEL) * v.capPerLevel;
}

export function expForLevel(level: number): number {
  if (level <= 1) return 0;
  return Math.round((((level - 6) * level + 17) * level - 12) * (50 / 3));
}

export function levelFromExp(exp: number): number {
  let lvl = STARTING_LEVEL;
  while (expForLevel(lvl + 1) <= exp) lvl++;
  return lvl;
}
