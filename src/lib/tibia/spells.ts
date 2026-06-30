import type { Vocation } from './vocations';

export type SpellElement = 'physical' | 'fire' | 'energy' | 'earth' | 'ice' | 'death' | 'holy' | 'healing';
export type SpellTarget = 'enemy' | 'self';

export interface Spell {
  id: string;
  name: string;
  /** Tibia incantation, e.g. exura. Pure flavour, shown in battle log. */
  words: string;
  manaCost: number;
  levelReq: number;
  cooldownRounds: number;
  target: SpellTarget;
  element: SpellElement;
  /**
   * Damage / healing formula: amount = base + magicLevel * mlMul + level/5 * lvlMul + random(0,variance).
   * For healing spells, treat the result as positive HP restored.
   */
  formula: {
    base: number;
    mlMul: number;
    lvlMul: number;
    variance: number;
  };
}

/**
 * Tibia 7.4 arena spellbook only — no post-7.4 additions.
 * Mana/cooldowns are approximations for the auto-resolver (stronger = higher cost).
 */
export const SPELLS: Record<Vocation, Spell[]> = {
  knight: [
    {
      id: 'light_healing',
      name: 'Light Healing',
      words: 'exura',
      manaCost: 25,
      levelReq: 1,
      cooldownRounds: 2,
      target: 'self',
      element: 'healing',
      formula: { base: 45, mlMul: 2.5, lvlMul: 2.5, variance: 12 },
    },
    {
      id: 'berserk',
      name: 'Berserk',
      words: 'exori',
      manaCost: 115,
      levelReq: 35,
      cooldownRounds: 3,
      target: 'enemy',
      element: 'physical',
      formula: { base: 30, mlMul: 1, lvlMul: 4, variance: 30 },
    },
  ],
  paladin: [
    {
      id: 'light_healing',
      name: 'Light Healing',
      words: 'exura',
      manaCost: 25,
      levelReq: 1,
      cooldownRounds: 2,
      target: 'self',
      element: 'healing',
      formula: { base: 45, mlMul: 2.5, lvlMul: 2.5, variance: 12 },
    },
    {
      id: 'ultimate_healing',
      name: 'Ultimate Healing',
      words: 'exura vita',
      manaCost: 160,
      levelReq: 1,
      cooldownRounds: 4,
      target: 'self',
      element: 'healing',
      formula: { base: 100, mlMul: 8, lvlMul: 1, variance: 25 },
    },
  ],
  sorcerer: [
    {
      id: 'light_healing',
      name: 'Light Healing',
      words: 'exura',
      manaCost: 25,
      levelReq: 1,
      cooldownRounds: 2,
      target: 'self',
      element: 'healing',
      formula: { base: 45, mlMul: 2.5, lvlMul: 2.5, variance: 12 },
    },
    {
      id: 'intense_healing',
      name: 'Intense Healing',
      words: 'exura gran',
      manaCost: 70,
      levelReq: 1,
      cooldownRounds: 3,
      target: 'self',
      element: 'healing',
      formula: { base: 60, mlMul: 4, lvlMul: 2, variance: 15 },
    },
    {
      id: 'ultimate_healing',
      name: 'Ultimate Healing',
      words: 'exura vita',
      manaCost: 160,
      levelReq: 1,
      cooldownRounds: 5,
      target: 'self',
      element: 'healing',
      formula: { base: 80, mlMul: 7, lvlMul: 1, variance: 20 },
    },
    {
      id: 'fire_wave',
      name: 'Fire Wave',
      words: 'exevo flam hur',
      manaCost: 40,
      levelReq: 1,
      cooldownRounds: 2,
      target: 'enemy',
      element: 'fire',
      formula: { base: 20, mlMul: 3.5, lvlMul: 3, variance: 18 },
    },
    {
      id: 'energy_wave',
      name: 'Energy Wave',
      words: 'exevo mort hur',
      manaCost: 50,
      levelReq: 1,
      cooldownRounds: 2,
      target: 'enemy',
      element: 'energy',
      formula: { base: 28, mlMul: 3.5, lvlMul: 3, variance: 20 },
    },
    {
      id: 'great_energy_beam',
      name: 'Great Energy Beam',
      words: 'exevo gran vis lux',
      manaCost: 100,
      levelReq: 1,
      cooldownRounds: 4,
      target: 'enemy',
      element: 'energy',
      formula: { base: 45, mlMul: 4.5, lvlMul: 4, variance: 28 },
    },
  ],
  druid: [
    {
      id: 'light_healing',
      name: 'Light Healing',
      words: 'exura',
      manaCost: 25,
      levelReq: 1,
      cooldownRounds: 2,
      target: 'self',
      element: 'healing',
      formula: { base: 45, mlMul: 2.5, lvlMul: 2.5, variance: 12 },
    },
    {
      id: 'intense_healing',
      name: 'Intense Healing',
      words: 'exura gran',
      manaCost: 70,
      levelReq: 1,
      cooldownRounds: 3,
      target: 'self',
      element: 'healing',
      formula: { base: 60, mlMul: 4, lvlMul: 2, variance: 15 },
    },
  ],
};
