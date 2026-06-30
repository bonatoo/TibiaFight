/**
 * World-boss single-attempt simulator.
 *
 * A world boss is a server-wide shared HP pool. Each attempt is one deterministic
 * fight: the player deals what damage they can over up to MAX_ROUNDS exchanges,
 * takes a beating, and walks away wounded but never dead (HP is clamped at 1 —
 * you always "make it home"). The returned damage_dealt is what gets subtracted
 * from the boss's shared HP.
 *
 * This intentionally sits next to — not on top of — `hunting-simulator.ts` so the
 * two can evolve independently (bosses have very different pacing + no loot).
 */

import type { Vocation } from './vocations';
import {
  meleeMaxDamage,
  meleeMinDamage,
  rollArmorReduction,
  rollCritical,
  rollDamage,
  spellAmount,
  tryBlock,
  magicResistMul,
} from './formulas';
import { makeRng } from './combat';

export const BOSS_MAX_ROUNDS = 20;

export interface BossCharacterSnapshot {
  id: string;
  name: string;
  vocation: Vocation;
  level: number;
  hpCurrent: number;
  mpCurrent: number;
  hpMax: number;
  mpMax: number;
  skills: {
    fist: number;
    sword: number;
    axe: number;
    club: number;
    distance: number;
    shielding: number;
    magic: number;
  };
  equipment: {
    weaponAtk: number;
    weaponType: 'sword' | 'axe' | 'club' | 'distance' | 'wand' | 'rod' | 'fist';
    shieldDef: number;
    armor: number;
    wandMin?: number;
    wandMax?: number;
  };
}

export interface BossSnapshot {
  id: string;
  name: string;
  attack: number;
  defense: number;
  armor: number;
  element: string;
  tier: number;
}

export type BossLogKind =
  | 'system'
  | 'combat'
  | 'spell'
  | 'block'
  | 'damage_taken'
  | 'retreat';

export interface BossLogEntry {
  t: number;
  kind: BossLogKind;
  message: string;
  damage?: number;
}

export interface BossAttemptResult {
  damageDealt: number;
  rounds: number;
  hpAfter: number;
  mpAfter: number;
  manaSpent: number;
  log: BossLogEntry[];
}

function pickWeaponSkill(c: BossCharacterSnapshot): { skill: number; key: string } {
  const t = c.equipment.weaponType;
  if (t === 'sword') return { skill: c.skills.sword, key: 'sword' };
  if (t === 'axe') return { skill: c.skills.axe, key: 'axe' };
  if (t === 'club') return { skill: c.skills.club, key: 'club' };
  if (t === 'distance') return { skill: c.skills.distance, key: 'distance' };
  if (t === 'wand' || t === 'rod') return { skill: c.skills.magic, key: 'magic' };
  return { skill: c.skills.fist, key: 'fist' };
}

function rollPlayerHit(
  c: BossCharacterSnapshot,
  boss: BossSnapshot,
  rng: () => number,
): number {
  const eq = c.equipment;
  const { skill } = pickWeaponSkill(c);
  let dmg: number;

  if (eq.weaponType === 'wand' || eq.weaponType === 'rod') {
    const min = eq.wandMin ?? 8;
    const max = eq.wandMax ?? 18;
    dmg = rollDamage(min, max, rng) + Math.floor(c.skills.magic * 0.5);
  } else {
    // Bosses are raid targets - full offensive stance.
    const max = meleeMaxDamage(eq.weaponAtk, skill, c.level, 'offensive');
    const min = meleeMinDamage(c.level);
    dmg = rollDamage(min, max, rng);
  }

  dmg = rollCritical(dmg, rng).dmg;

  // Boss armor absorbs a portion of each hit.
  const reduction = rollArmorReduction(boss.armor, rng);
  return Math.max(1, dmg - reduction);
}

function rollBossHit(
  c: BossCharacterSnapshot,
  boss: BossSnapshot,
  rng: () => number,
): { dealt: number; blocked: boolean } {
  // Bosses hit hard and fast; floor is 55% of max atk.
  const incoming = rollDamage(Math.floor(boss.attack * 0.55), boss.attack, rng);
  const block = tryBlock(
    c.equipment.shieldDef,
    c.skills.shielding,
    c.level,
    'balanced',
    incoming,
    rng,
  );
  if (block.blocked) return { dealt: 0, blocked: true };
  const armor = rollArmorReduction(c.equipment.armor, rng);
  let dealt = Math.max(0, block.reduced - armor);
  // Element-based resistance (heavy armor knights shrug magic a bit).
  if (boss.element !== 'physical') {
    dealt = Math.floor(dealt * magicResistMul(c.vocation));
  }
  return { dealt, blocked: false };
}

export interface SimulateBossAttemptInput {
  character: BossCharacterSnapshot;
  boss: BossSnapshot;
  seed: number;
  /** Server-side cap on damage so one hero can't solo a raid (0 = unlimited). */
  damageCap?: number;
  /** Per-attempt round cap; defaults to `BOSS_MAX_ROUNDS`. */
  maxRounds?: number;
}

/**
 * Runs one boss attempt. Never lets the player hit 0 HP (clamped to 1), so
 * repeated attempts are gold/time sinks not perma-deaths.
 */
export function simulateBossAttempt(input: SimulateBossAttemptInput): BossAttemptResult {
  const { character, boss, seed, damageCap = 0 } = input;
  const maxRounds = input.maxRounds ?? BOSS_MAX_ROUNDS;
  const rng = makeRng(seed);
  const log: BossLogEntry[] = [];
  const v = character.vocation;

  let hp = Math.max(1, character.hpCurrent);
  let mp = Math.max(0, character.mpCurrent);
  let damageDealt = 0;
  let manaSpent = 0;
  let round = 0;
  let t = 0;

  log.push({
    t: 0,
    kind: 'system',
    message: `${character.name} engages ${boss.name}!`,
  });

  while (round < maxRounds) {
    if (damageCap > 0 && damageDealt >= damageCap) {
      log.push({
        t,
        kind: 'retreat',
        message: `${character.name} has dealt the maximum damage allowed per attempt.`,
      });
      break;
    }
    round++;
    t += 2;

    // Offensive spell layer.
    let spellDmg = 0;
    if ((v === 'sorcerer' || v === 'druid') && mp >= 40) {
      const s = spellAmount(
        { base: 45, mlMul: 5, lvlMul: 3, variance: 16 },
        character.skills.magic,
        character.level,
        rng,
      );
      spellDmg = Math.floor(s * magicResistBossMul(boss));
      mp -= 40;
      manaSpent += 40;
      log.push({
        t,
        kind: 'spell',
        message: `You unleash a devastating spell on ${boss.name} for ${spellDmg} damage.`,
        damage: spellDmg,
      });
    } else if (v === 'paladin' && mp >= 35) {
      const s = spellAmount(
        { base: 35, mlMul: 3.5, lvlMul: 2.6, variance: 12 },
        character.skills.magic,
        character.level,
        rng,
      );
      spellDmg = s; // holy spear = physical-ish, skip resist
      mp -= 35;
      manaSpent += 35;
      log.push({
        t,
        kind: 'spell',
        message: `You hurl a divine missile at ${boss.name} for ${s} damage.`,
        damage: s,
      });
    } else if (v === 'knight' && mp >= 15 && hp < character.hpMax * 0.5) {
      // Emergency heal (Exura Ico flavour).
      const heal = spellAmount(
        { base: 40, mlMul: 2, lvlMul: 1.6, variance: 8 },
        character.skills.magic,
        character.level,
        rng,
      );
      hp = Math.min(character.hpMax, hp + heal);
      mp -= 15;
      manaSpent += 15;
      log.push({
        t,
        kind: 'spell',
        message: `You chant Exura Ico and heal for ${heal} HP.`,
        damage: -heal,
      });
    }

    // Auto-attack / wand.
    const hit = rollPlayerHit(character, boss, rng);
    const totalDmg = hit + spellDmg;
    damageDealt += totalDmg;
    log.push({
      t,
      kind: 'combat',
      message: `You hit ${boss.name} for ${hit} damage.`,
      damage: hit,
    });

    // Boss retaliation.
    const bossHit = rollBossHit(character, boss, rng);
    if (bossHit.blocked) {
      log.push({
        t,
        kind: 'block',
        message: `Your shield turns aside ${boss.name}'s blow.`,
      });
    } else if (bossHit.dealt > 0) {
      // Clamp to 1 HP: bosses do not perma-kill in an attempt.
      const taken = Math.min(hp - 1, bossHit.dealt);
      hp -= taken;
      log.push({
        t,
        kind: 'damage_taken',
        message: `${boss.name} strikes you for ${bossHit.dealt} damage.`,
        damage: bossHit.dealt,
      });
      if (hp <= 1) {
        log.push({
          t,
          kind: 'retreat',
          message: `You can barely stand. You retreat to recover.`,
        });
        break;
      }
    }
  }

  log.push({
    t,
    kind: 'system',
    message: `Attempt ended. You dealt ${damageDealt} damage.`,
  });

  return {
    damageDealt,
    rounds: round,
    hpAfter: Math.max(1, hp),
    mpAfter: Math.max(0, mp),
    manaSpent,
    log,
  };
}

/**
 * Rough magic resistance when the boss's element is opposed to the spell.
 * Only applied to caster spells (paladin holy spells are treated as physical-ish).
 */
function magicResistBossMul(boss: BossSnapshot): number {
  switch (boss.element) {
    case 'fire':
      return 0.9;
    case 'energy':
      return 0.88;
    case 'ice':
      return 0.92;
    case 'death':
      return 0.85;
    default:
      return 1;
  }
}
