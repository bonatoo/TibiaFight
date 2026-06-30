/**
 * Classic Tibia 7.4 rune system.
 *
 * Crafting vocations (7.4-style):
 *   Knight    — cannot craft any runes
 *   Paladin   — HMM only
 *   Sorcerer  — HMM, GFB, SD (no healing runes)
 *   Druid     — HMM, GFB, IH, UH (no SD)
 */

import type { Vocation } from './vocations';

export type RuneId = 'ih_rune' | 'uh_rune' | 'hmm_rune' | 'sd_rune' | 'gfb_rune';
export type RuneEffectKind = 'heal' | 'damage' | 'damage_aoe';

/** Global delay after any successful craft (ms). */
export const GLOBAL_RUNE_COOLDOWN_MS = 2500;

export interface RuneMakingSpell {
  id: string;
  incantation: string;
  runeId: RuneId;
  runeName: string;
  manaCost: number;
  blankRunes: number;
  runesProduced: number;
  minLevel: number;
  minMagicLevel: number;
  vocations: Vocation[];
}

export const RUNE_MAKING_SPELLS: RuneMakingSpell[] = [
  {
    id: 'adura',
    incantation: 'adura gran',
    runeId: 'ih_rune',
    runeName: 'Intense Healing',
    manaCost: 120,
    blankRunes: 1,
    runesProduced: 1,
    minLevel: 10,
    minMagicLevel: 3,
    vocations: ['druid'],
  },
  {
    id: 'exura_gran',
    incantation: 'exura gran',
    runeId: 'uh_rune',
    runeName: 'Ultimate Healing',
    manaCost: 400,
    blankRunes: 1,
    runesProduced: 1,
    minLevel: 20,
    minMagicLevel: 10,
    vocations: ['druid'],
  },
  {
    id: 'adori_gran',
    incantation: 'adori gran',
    runeId: 'hmm_rune',
    runeName: 'Heavy Magic Missile',
    manaCost: 350,
    blankRunes: 1,
    runesProduced: 1,
    minLevel: 15,
    minMagicLevel: 5,
    vocations: ['druid', 'sorcerer', 'paladin'],
  },
  {
    id: 'adevo_mas_flam',
    incantation: 'adevo mas flam',
    runeId: 'gfb_rune',
    runeName: 'Great Fireball',
    manaCost: 530,
    blankRunes: 1,
    runesProduced: 4,
    minLevel: 25,
    minMagicLevel: 9,
    vocations: ['sorcerer', 'druid'],
  },
  {
    id: 'adori_mas_mort',
    incantation: 'adori mas mort',
    runeId: 'sd_rune',
    runeName: 'Sudden Death',
    manaCost: 985,
    blankRunes: 1,
    runesProduced: 1,
    minLevel: 45,
    minMagicLevel: 15,
    vocations: ['sorcerer'],
  },
];

export const RUNE_MAKING_BY_ID = new Map(RUNE_MAKING_SPELLS.map((r) => [r.id, r]));

/** Spells shown in the rune workshop for this vocation (knight: all rows, disabled). */
export function runeSpellsForDisplay(vocation: Vocation): RuneMakingSpell[] {
  if (vocation === 'knight') return [...RUNE_MAKING_SPELLS];
  if (vocation === 'paladin') return RUNE_MAKING_SPELLS.filter((s) => s.runeId === 'hmm_rune');
  if (vocation === 'sorcerer') {
    return RUNE_MAKING_SPELLS.filter((s) =>
      ['hmm_rune', 'gfb_rune', 'sd_rune'].includes(s.runeId),
    );
  }
  if (vocation === 'druid') {
    return RUNE_MAKING_SPELLS.filter((s) =>
      ['hmm_rune', 'gfb_rune', 'ih_rune', 'uh_rune'].includes(s.runeId),
    );
  }
  return [];
}

export function remainingGlobalCraftCooldownMs(
  lastCraftAt: string | null | undefined,
  now: Date = new Date(),
): number {
  if (!lastCraftAt) return 0;
  const elapsed = now.getTime() - new Date(lastCraftAt).getTime();
  return Math.max(0, GLOBAL_RUNE_COOLDOWN_MS - elapsed);
}

export function isAttackRuneSpell(spell: RuneMakingSpell): boolean {
  return spell.runeId === 'hmm_rune' || spell.runeId === 'gfb_rune' || spell.runeId === 'sd_rune';
}

export interface RuneEffect {
  id: RuneId;
  name: string;
  kind: RuneEffectKind;
  base: number;
  variance: number;
  mlScale: number;
  lvlScale: number;
  levelReq: number;
  minMagicLevel: number;
}

export const RUNES: Record<RuneId, RuneEffect> = {
  ih_rune:  { id: 'ih_rune',  name: 'Intense Healing',    kind: 'heal',       base: 100, variance: 100, mlScale: 6,  lvlScale: 0, levelReq: 1,  minMagicLevel: 3  },
  uh_rune:  { id: 'uh_rune',  name: 'Ultimate Healing',   kind: 'heal',       base: 250, variance: 150, mlScale: 12, lvlScale: 0, levelReq: 20, minMagicLevel: 4  },
  hmm_rune: { id: 'hmm_rune', name: 'Heavy Magic Missile',kind: 'damage',     base: 40,  variance: 40,  mlScale: 5,  lvlScale: 0, levelReq: 15, minMagicLevel: 5  },
  gfb_rune: { id: 'gfb_rune', name: 'Great Fireball',     kind: 'damage_aoe', base: 60,  variance: 50,  mlScale: 7,  lvlScale: 0, levelReq: 25, minMagicLevel: 9  },
  sd_rune:  { id: 'sd_rune',  name: 'Sudden Death',       kind: 'damage',     base: 120, variance: 60,  mlScale: 9,  lvlScale: 0, levelReq: 30, minMagicLevel: 15 },
};

export function rollRuneAmount(rune: RuneEffect, level: number, rng: () => number, magicLevel = 0): number {
  return Math.floor(rune.base + rng() * rune.variance + magicLevel * rune.mlScale + level * rune.lvlScale);
}

export function canCastRune(rune: RuneEffect, magicLevel: number): boolean {
  return magicLevel >= rune.minMagicLevel;
}
