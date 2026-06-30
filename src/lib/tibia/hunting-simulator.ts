/**
 * Hunting (PvE) simulator — Tibia 7.4 flavour.
 *
 * Pure deterministic function. Given a character snapshot, a hunting place
 * with weighted monsters + per-monster loot tables, and a duration, it runs
 * the entire session in one pass and returns exp / gold / loot / a rolling
 * Tibia-style log + skill tries earned.
 *
 * Engine philosophy:
 *   - One monster fight = N rounds (~2 sec each) until monster or player dies.
 *   - Between fights: short walk (2-5 sec) + brief idle regen (3 sec).
 *   - Vocation flavour:
 *       * Knight  - melee, big HP, high regen.
 *       * Paladin - distance + holy heals.
 *       * Sorc/Druid - wand/rod tick + occasional offensive spell.
 *   - Death: no XP/gold/loot/session skill tries; % XP loss from total (incl.
 *     hunt kills); combat skill levels lose 1–2 levels but never below 10; session ends.
 */

import type { Vocation } from './vocations';
import { maxHp, maxMana } from './vocations';
import { getProfitCapForPlace } from './hunting-profit-estimate';

/** Scales displayed profit (est.) to ~7.4-era gp/h before per-place caps; ~40–60% of raw exp×profit feel. */
const SEVEN4_PROFIT_ESTIMATE_SCALE = 0.5;
import { computeExperienceAfterHuntDeath } from './hunt-death-penalty';
import {
  meleeMaxDamage,
  meleeMinDamage,
  rollDamage,
  rollArmorReduction,
  tryBlock,
  rollCritical,
  spellAmount,
} from './formulas';
import { makeRng } from './combat';
import { RUNES, rollRuneAmount } from './runes';

export interface HuntCharacterSnapshot {
  id: string;
  name: string;
  vocation: Vocation;
  level: number;
  experience: number;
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
  /** Small health potions (`health_potion`) in backpack — ~60–80 HP per drink. */
  healthPotions?: number;
  /** Strong health potions (`strong_health_potion`) — ~150–200 HP per drink. */
  strongHealthPotions?: number;
  manaPotions?: number;
  /** Filled runes in backpack (charges). Auto-activated during hunts. */
  runes?: {
    ih?: number;
    uh?: number;
    hmm?: number;
    sd?: number;
    gfb?: number;
  };
}

export interface MonsterSnapshot {
  id: string;
  name: string;
  hp: number;
  exp: number;
  attack: number;
  defense: number;
  armor: number;
  element: string;
  speed: number;
  weight: number;
}

export interface LootDrop {
  itemId: string;
  chance: number;
  min: number;
  max: number;
}

export interface HuntPlaceSnapshot {
  id: string;
  name: string;
  recommendedMinLevel: number;
  recommendedMaxLevel: number;
  recommendedVocations?: Vocation[] | null;
  baseExpPerHour: number;
  dangerLevel: number;
  /** When both set, per-kill gold (if any) is uniform in this inclusive range. */
  lootGoldMin?: number | null;
  lootGoldMax?: number | null;
  monsters: MonsterSnapshot[];
  /** Map of monster_id -> drop list. */
  loot: Record<string, LootDrop[]>;
}

export type HuntLogKind =
  | 'system'
  | 'combat'
  | 'kill'
  | 'loot'
  | 'lootbag'
  | 'damage_taken'
  | 'spell'
  | 'block'
  | 'potion'
  | 'death';

export interface HuntLogEntry {
  t: number; // seconds into session
  kind: HuntLogKind;
  message: string;
  damage?: number;
  hpAfter?: number;
  monsterId?: string;
}

export interface HuntSessionResult {
  expGained: number;
  goldGained: number;
  monstersKilled: number;
  damageDealt: number;
  damageTaken: number;
  died: boolean;
  expLost: number;
  loot: Record<string, number>; // itemId -> total qty
  log: HuntLogEntry[];
  skillTries: Record<string, number>;
  finalHp: number;
  finalMp: number;
  totalSeconds: number;
  /** Potions actually drunk during the session — caller deducts from inventory. */
  potionsConsumed: { health: number; strongHealth: number; mana: number };
  /** Potions still left in backpack at end of session. */
  potionsRemaining: { health: number; strongHealth: number; mana: number };
  /** Runes consumed this session — caller deducts from inventory. */
  runesConsumed: { ih: number; uh: number; hmm: number; sd: number; gfb: number };
  /** Runes left in backpack at end of session. */
  runesRemaining: { ih: number; uh: number; hmm: number; sd: number; gfb: number };
  lootbag?: LootbagResult;
  /**
   * Only when `died`: total XP after temple penalty (DB should set experience to this).
   * Includes no hunt "reward" — session kill XP was only used to compute the % loss.
   */
  experienceAfterDeath?: number;
}

export interface LootbagResult {
  enabled: boolean;
  success: boolean;
  bonusGold: number;
  message: string;
}

const FIGHT_MAX_ROUNDS = 25;

export interface HuntRateEstimate {
  expPerHour: number;
  goldPerHour: number;
  levelFactor: number;
  skillFactor: number;
  gearFactor: number;
  vocationFactor: number;
  survivalFactor: number;
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

interface PlayerState {
  hp: number;
  mp: number;
  maxHp: number;
  maxMp: number;
  hpRegenPerSec: number;
  mpRegenPerSec: number;
  healthPotions: number;
  strongHealthPotions: number;
  manaPotions: number;
  /** Shared potion cooldown counter in rounds. 0 = can drink. */
  potionCooldown: number;
  potionsHealthUsed: number;
  potionsStrongHealthUsed: number;
  potionsManaUsed: number;
  outOfHealthWarned: boolean;
  outOfManaWarned: boolean;
  runes: { ih: number; uh: number; hmm: number; sd: number; gfb: number };
  runesUsed: { ih: number; uh: number; hmm: number; sd: number; gfb: number };
  /** Runes share a 1-round cooldown to avoid spamming several per round. */
  runeCooldown: number;
}

const SMALL_HEALTH_POT_MIN = 60;
const SMALL_HEALTH_POT_MAX = 80;
const STRONG_HEALTH_POT_MIN = 150;
const STRONG_HEALTH_POT_MAX = 200;
const MANA_POT_MIN = 70;
const MANA_POT_MAX = 120;
const POTION_COOLDOWN_ROUNDS = 2;
/** Auto-drink when below ~50–60% max HP. */
const HP_POT_THRESHOLD = 0.55;
const STRONG_POT_PREFERRED_BELOW = 0.35;
const PANIC_HP_RATIO = 0.12;
const MP_POT_THRESHOLD = 0.2;

/**
 * Pre-attack healing rune check. Prefers UH over IH, falls through to
 * `maybeUsePotion` when no healing rune is available.
 *
 * Returns the extra seconds spent on the consumable (0 or 1). A rune is
 * instant in real Tibia but we charge a 1-second delay for consistency with
 * the potion flow — it reads better in the log.
 */
function maybeUseHealRune(
  c: HuntCharacterSnapshot,
  player: PlayerState,
  rng: () => number,
  log: HuntLogEntry[],
  t: number,
): boolean {
  if (player.runeCooldown > 0) return false;
  const hpRatio = player.hp / player.maxHp;
  // Severe pinch: Ultimate Healing if we can.
  if (hpRatio < 0.25 && player.runes.uh > 0) {
    const amount = rollRuneAmount(RUNES.uh_rune, c.level, rng, c.skills.magic);
    player.hp = Math.min(player.maxHp, player.hp + amount);
    player.runes.uh -= 1;
    player.runesUsed.uh += 1;
    player.runeCooldown = 1;
    log.push({
      t: t + 1,
      kind: 'potion',
      message: `${c.name} uses an Ultimate Healing rune and heals for ${amount} HP.`,
      damage: amount,
      hpAfter: player.hp,
    });
    return true;
  }
  // Moderate pinch: Intense Healing.
  if (hpRatio < 0.4 && player.runes.ih > 0) {
    const amount = rollRuneAmount(RUNES.ih_rune, c.level, rng, c.skills.magic);
    player.hp = Math.min(player.maxHp, player.hp + amount);
    player.runes.ih -= 1;
    player.runesUsed.ih += 1;
    player.runeCooldown = 1;
    log.push({
      t: t + 1,
      kind: 'potion',
      message: `${c.name} uses an Intense Healing rune and heals for ${amount} HP.`,
      damage: amount,
      hpAfter: player.hp,
    });
    return true;
  }
  return false;
}

/**
 * Pre-attack attack rune. Returns damage added to this round's attack, or 0.
 * Casters prefer SD/HMM over wand ticks when facing meaty targets.
 */
function maybeUseAttackRune(
  c: HuntCharacterSnapshot,
  player: PlayerState,
  monsterHpRatio: number,
  rng: () => number,
  log: HuntLogEntry[],
  t: number,
  monsterName: string,
  monsterId: string,
): number {
  if (player.runeCooldown > 0) return 0;
  // Only fire on meaty targets — avoid burning rare runes on low mobs.
  if (monsterHpRatio < 0.6) return 0;
  // Sudden Death: top-tier nuke, save for casters since the spell pool is
  // small. Knights/paladins benefit too but less so.
  if (player.runes.sd > 0 && rng() < 0.4) {
    const amount = rollRuneAmount(RUNES.sd_rune, c.level, rng, c.skills.magic);
    player.runes.sd -= 1;
    player.runesUsed.sd += 1;
    player.runeCooldown = 1;
    log.push({
      t,
      kind: 'spell',
      message: `${c.name} hurls a Sudden Death rune at the ${monsterName} for ${amount} damage.`,
      damage: amount,
      monsterId,
    });
    return amount;
  }
  if (player.runes.hmm > 0 && rng() < 0.5) {
    const amount = rollRuneAmount(RUNES.hmm_rune, c.level, rng, c.skills.magic);
    player.runes.hmm -= 1;
    player.runesUsed.hmm += 1;
    player.runeCooldown = 1;
    log.push({
      t,
      kind: 'spell',
      message: `${c.name} launches a Heavy Magic Missile at the ${monsterName} for ${amount} damage.`,
      damage: amount,
      monsterId,
    });
    return amount;
  }
  if (player.runes.gfb > 0 && rng() < 0.25) {
    const amount = rollRuneAmount(RUNES.gfb_rune, c.level, rng, c.skills.magic);
    player.runes.gfb -= 1;
    player.runesUsed.gfb += 1;
    player.runeCooldown = 1;
    log.push({
      t,
      kind: 'spell',
      message: `${c.name} throws a Great Fireball at the ${monsterName} for ${amount} damage.`,
      damage: amount,
      monsterId,
    });
    return amount;
  }
  return 0;
}

/**
 * Picks which health vial to drink: prefer strong in emergencies, small when
 * merely low (saves big pots for real danger).
 */
function pickHealthPotionKind(player: PlayerState, hpRatio: number): 'small' | 'strong' | null {
  const hasS = player.healthPotions > 0;
  const hasStr = player.strongHealthPotions > 0;
  if (!hasS && !hasStr) return null;
  if (hpRatio < STRONG_POT_PREFERRED_BELOW) {
    if (hasStr) return 'strong';
    return hasS ? 'small' : null;
  }
  if (hasS) return 'small';
  return hasStr ? 'strong' : null;
}

/**
 * Tries to drink a health (or strong health) potion. Panic: may drink despite
 * cooldown when HP is critically low. Returns extra seconds (0 or 1).
 */
function tryDrinkHealthPotion(
  c: HuntCharacterSnapshot,
  player: PlayerState,
  rng: () => number,
  log: HuntLogEntry[],
  t: number,
): number {
  const hpRatio = player.hp / player.maxHp;
  if (hpRatio >= HP_POT_THRESHOLD) return 0;
  if (player.healthPotions <= 0 && player.strongHealthPotions <= 0) {
    if (!player.outOfHealthWarned) {
      player.outOfHealthWarned = true;
      log.push({
        t,
        kind: 'potion',
        message: `${c.name} tried to drink a health potion but has none left!`,
      });
    }
    return 0;
  }
  const panic = hpRatio < PANIC_HP_RATIO;
  if (player.potionCooldown > 0 && !panic) return 0;

  const kind = pickHealthPotionKind(player, hpRatio);
  if (kind === null) return 0;

  let heal: number;
  let label: string;
  if (kind === 'strong') {
    heal = rollDamage(STRONG_HEALTH_POT_MIN, STRONG_HEALTH_POT_MAX, rng);
    player.strongHealthPotions -= 1;
    player.potionsStrongHealthUsed += 1;
    label = 'a strong health potion';
  } else {
    heal = rollDamage(SMALL_HEALTH_POT_MIN, SMALL_HEALTH_POT_MAX, rng);
    player.healthPotions -= 1;
    player.potionsHealthUsed += 1;
    label = 'a health potion';
  }
  player.hp = Math.min(player.maxHp, player.hp + heal);
  player.potionCooldown = POTION_COOLDOWN_ROUNDS;
  log.push({
    t: t + 1,
    kind: 'potion',
    message: `${c.name} drinks ${label} and heals for ${heal} HP.`,
    damage: heal,
    hpAfter: player.hp,
  });
  return 1;
}

/**
 * At round start: healing rune already considered by caller, then this runs
 * before attacks. After monster hits, call `tryDrinkHealthPotion` again
 * (same function) so big hits are answered immediately. Mana uses shared
 * cooldown and only if health did not need a potion.
 */
function maybeUsePotion(
  c: HuntCharacterSnapshot,
  player: PlayerState,
  rng: () => number,
  log: HuntLogEntry[],
  t: number,
): number {
  const healthExtra = tryDrinkHealthPotion(c, player, rng, log, t);
  if (healthExtra > 0) return healthExtra;
  if (player.potionCooldown > 0) return 0;

  const isCaster = c.vocation === 'sorcerer' || c.vocation === 'druid';
  const mpRatio = player.mp / player.maxMp;

  if (isCaster && mpRatio < MP_POT_THRESHOLD) {
    if (player.manaPotions > 0) {
      const restore = rollDamage(MANA_POT_MIN, MANA_POT_MAX, rng);
      player.mp = Math.min(player.maxMp, player.mp + restore);
      player.manaPotions -= 1;
      player.potionsManaUsed += 1;
      player.potionCooldown = POTION_COOLDOWN_ROUNDS;
      log.push({
        t: t + 1,
        kind: 'potion',
        message: `${c.name} drinks a mana potion and restores ${restore} MP.`,
        damage: restore,
      });
      return 1;
    }
    if (!player.outOfManaWarned) {
      player.outOfManaWarned = true;
      log.push({
        t,
        kind: 'potion',
        message: `${c.name} tried to drink a mana potion but has none left!`,
      });
    }
  }

  return 0;
}

function pickWeighted<T extends { weight: number }>(items: T[], rng: () => number): T {
  const total = items.reduce((s, m) => s + m.weight, 0);
  let r = rng() * total;
  for (const it of items) {
    r -= it.weight;
    if (r <= 0) return it;
  }
  return items[items.length - 1];
}

function vocationRegen(vocation: Vocation): { hp: number; mp: number } {
  switch (vocation) {
    case 'knight':
      return { hp: 4, mp: 0.3 };
    case 'paladin':
      return { hp: 2.5, mp: 1.5 };
    case 'sorcerer':
      return { hp: 1, mp: 4 };
    case 'druid':
      return { hp: 1.2, mp: 4 };
  }
}

function pickWeaponSkill(c: HuntCharacterSnapshot): { skill: number; key: string } {
  const t = c.equipment.weaponType;
  if (t === 'sword') return { skill: c.skills.sword, key: 'sword' };
  if (t === 'axe') return { skill: c.skills.axe, key: 'axe' };
  if (t === 'club') return { skill: c.skills.club, key: 'club' };
  if (t === 'distance') return { skill: c.skills.distance, key: 'distance' };
  if (t === 'wand' || t === 'rod') return { skill: c.skills.magic, key: 'magic' };
  return { skill: c.skills.fist, key: 'fist' };
}

function rollPlayerHit(c: HuntCharacterSnapshot, monster: MonsterSnapshot, rng: () => number): number {
  const eq = c.equipment;
  const { skill } = pickWeaponSkill(c);
  let dmg: number;

  if (eq.weaponType === 'wand' || eq.weaponType === 'rod') {
    // Wand/rod fixed range, magic level adds a small flat bonus.
    const min = eq.wandMin ?? 8;
    const max = eq.wandMax ?? 18;
    dmg = rollDamage(min, max, rng) + Math.floor(c.skills.magic * 0.5);
  } else {
    // Hunters in 7.4 typically fought on FULL ATTACK against weak monsters
    // (shield still blocked). Use 'offensive' mode for max DPS.
    const max = meleeMaxDamage(eq.weaponAtk, skill, c.level, 'offensive');
    const min = meleeMinDamage(c.level);
    dmg = rollDamage(min, max, rng);
  }

  // Crit roll.
  const { dmg: critDmg } = rollCritical(dmg, rng);
  dmg = critDmg;

  // Monster armor.
  const reduction = rollArmorReduction(monster.armor, rng);
  return Math.max(1, dmg - reduction);
}

function rollMonsterHit(
  c: HuntCharacterSnapshot,
  monster: MonsterSnapshot,
  rng: () => number,
): { dealt: number; blocked: boolean } {
  const incoming = rollDamage(Math.floor(monster.attack * 0.5), monster.attack, rng);
  // Try to block with shield first.
  const block = tryBlock(c.equipment.shieldDef, c.skills.shielding, c.level, 'balanced', incoming, rng);
  if (block.blocked) return { dealt: 0, blocked: true };
  // Then armor reduction.
  const armor = rollArmorReduction(c.equipment.armor, rng);
  return { dealt: Math.max(0, block.reduced - armor), blocked: false };
}

function rollLootDrops(loot: LootDrop[], rng: () => number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const drop of loot) {
    if (rng() < drop.chance) {
      const qty = drop.min + Math.floor(rng() * (drop.max - drop.min + 1));
      if (qty > 0) out[drop.itemId] = (out[drop.itemId] ?? 0) + qty;
    }
  }
  return out;
}

function rollGold(monster: MonsterSnapshot, dangerLevel: number, rng: () => number): number {
  // Tibia-7.4-style: monster exp loosely correlates with gold drop ceiling.
  // Bumped from earlier pass — old Tibia gold drops were chunky, especially
  // mid-tier monsters (rotworm 0-22 gp, orc warrior 0-30, dragon 0-100).
  if (rng() > 0.92) return 0; // ~92% drop chance, classic gold pile
  const base = monster.exp * 0.6 + 4;
  const variance = base * 1.0;
  const gold = (base + rng() * variance) * (1 + dangerLevel * 0.08);
  return Math.max(1, Math.floor(gold));
}

function rollGoldForKill(
  monster: MonsterSnapshot,
  place: HuntPlaceSnapshot,
  rng: () => number,
): number {
  if (rng() > 0.92) return 0;
  const gmin = place.lootGoldMin;
  const gmax = place.lootGoldMax;
  if (gmin != null && gmax != null) {
    const lo = Math.min(gmin, gmax);
    const hi = Math.max(gmin, gmax);
    return Math.floor(lo + rng() * (hi - lo + 1));
  }
  return rollGold(monster, place.dangerLevel, rng);
}

interface FightResult {
  rounds: number;
  damageDealt: number;
  damageTaken: number;
  killed: boolean;
  triesGained: Record<string, number>;
  manaSpent: number;
}

function fightOneMonster(
  c: HuntCharacterSnapshot,
  player: PlayerState,
  monster: MonsterSnapshot,
  rng: () => number,
  log: HuntLogEntry[],
  tNow: number,
  opts?: { cooldownDecayMultiplier?: number },
): FightResult {
  const cooldownDecay = opts?.cooldownDecayMultiplier ?? 1;
  let mhp = monster.hp;
  let damageDealt = 0;
  let damageTaken = 0;
  let manaSpent = 0;
  const triesGained: Record<string, number> = {};
  const weaponKey = pickWeaponSkill(c).key;
  const v = c.vocation;

  let round = 0;
  let t = tNow;
  let weaponHits = 0;
  let blockedHits = 0;
  let spellsCast = 0;
  while (mhp > 0 && player.hp > 0 && round < FIGHT_MAX_ROUNDS) {
    round++;
    t += 2; // 2-second exchange

    // Tick consumable cooldowns at the start of each round.
    if (player.potionCooldown > 0)
      player.potionCooldown = Math.max(0, player.potionCooldown - cooldownDecay);
    if (player.runeCooldown > 0)
      player.runeCooldown = Math.max(0, player.runeCooldown - cooldownDecay);

    // Healing runes take priority over potions — runes out-heal potions
    // and don't share the potion drink cooldown.
    const usedHealRune = maybeUseHealRune(c, player, rng, log, t);
    if (usedHealRune) t += 1;
    else t += maybeUsePotion(c, player, rng, log, t);

    // Offensive rune for meaty targets (fires instead of spell if it triggers).
    const runeDmg = maybeUseAttackRune(
      c,
      player,
      mhp / monster.hp,
      rng,
      log,
      t,
      monster.name,
      monster.id,
    );

    // Optional offensive spell for casters / paladin if they can afford it.
    // Skip the mana-based spell when a rune already fired this round.
    let spellDmg = runeDmg;
    if (runeDmg === 0 && (v === 'sorcerer' || v === 'druid') && player.mp >= 25 && rng() < 0.55) {
      const s = spellAmount(
        { base: 30, mlMul: 4, lvlMul: 2.5, variance: 12 },
        c.skills.magic,
        c.level,
        rng,
      );
      spellDmg = s;
      manaSpent += 25;
      player.mp -= 25;
      spellsCast++;
      log.push({
        t,
        kind: 'spell',
        message: `You cast a spell on the ${monster.name} for ${s} damage.`,
        damage: s,
        monsterId: monster.id,
      });
    } else if (runeDmg === 0 && v === 'paladin' && player.mp >= 30 && mhp > 80 && rng() < 0.3) {
      // Divine Missile / Ethereal Spear flavour.
      const s = spellAmount(
        { base: 25, mlMul: 3, lvlMul: 2.4, variance: 10 },
        c.skills.magic,
        c.level,
        rng,
      );
      spellDmg = s;
      manaSpent += 30;
      player.mp -= 30;
      spellsCast++;
      log.push({
        t,
        kind: 'spell',
        message: `You hurl a divine missile at the ${monster.name} for ${s} damage.`,
        damage: s,
        monsterId: monster.id,
      });
    }

    // Auto-attack hit.
    const hit = rollPlayerHit(c, monster, rng);
    weaponHits++;
    const totalDmg = hit + spellDmg;
    mhp -= totalDmg;
    damageDealt += totalDmg;
    log.push({
      t,
      kind: 'combat',
      message: `You hit the ${monster.name} for ${hit} damage.`,
      damage: hit,
      monsterId: monster.id,
    });

    if (mhp <= 0) break;

    // Monster strikes back.
    const monsterHit = rollMonsterHit(c, monster, rng);
    if (monsterHit.blocked) {
      blockedHits++;
      log.push({
        t,
        kind: 'block',
        message: `Your shield blocks the ${monster.name}'s strike.`,
        monsterId: monster.id,
      });
    } else if (monsterHit.dealt > 0) {
      player.hp -= monsterHit.dealt;
      damageTaken += monsterHit.dealt;
      log.push({
        t,
        kind: 'damage_taken',
        message: `${monster.name} hits you for ${monsterHit.dealt} damage.`,
        damage: monsterHit.dealt,
        hpAfter: Math.max(0, player.hp),
        monsterId: monster.id,
      });
    }

    // Drink immediately after a hit so large single hits do not "skip" a whole round of healing.
    if (player.hp > 0) {
      t += tryDrinkHealthPotion(c, player, rng, log, t);
    }

    // Emergency spell heal if still low and we can afford it.
    if (player.hp > 0 && player.hp / player.maxHp < 0.45) {
      if ((v === 'paladin' || v === 'druid') && player.mp >= 60) {
        const heal = spellAmount(
          { base: 50, mlMul: 4, lvlMul: 1.5, variance: 12 },
          c.skills.magic,
          c.level,
          rng,
        );
        player.hp = Math.min(player.maxHp, player.hp + heal);
        player.mp -= 60;
        manaSpent += 60;
        spellsCast++;
        log.push({
          t,
          kind: 'spell',
          message: `You cast a healing spell and restore ${heal} HP.`,
          damage: heal,
          hpAfter: player.hp,
        });
      } else if (v === 'knight' && player.mp >= 55) {
        const heal = spellAmount(
          { base: 45, mlMul: 2, lvlMul: 1.2, variance: 10 },
          c.skills.magic,
          c.level,
          rng,
        );
        player.hp = Math.min(player.maxHp, player.hp + heal);
        player.mp -= 55;
        manaSpent += 55;
        spellsCast++;
        log.push({
          t,
          kind: 'spell',
          message: `You cast Exura Ico and restore ${heal} HP.`,
          damage: heal,
          hpAfter: player.hp,
        });
      }
    }
  }

  // Tibia 7.4 skill advancement was glacial. Calibrated so a 30-min hunt
  // yields ~80-150 weapon tries and barely any magic ticks for non-casters.
  // Shielding trains in parallel with sword/axe/club/distance (7.4 flavour):
  // each weapon try awards an identical Shielding try. Fist does NOT train
  // Shielding. Block-based Shielding gain is no longer used.
  const killed = mhp <= 0;
  if (killed) {
    // Main weapon: ~70% of kills grant a try.
    if (rng() < 0.7) {
      triesGained[weaponKey] = (triesGained[weaponKey] ?? 0) + 1;
      if (
        weaponKey === 'sword' ||
        weaponKey === 'axe' ||
        weaponKey === 'club' ||
        weaponKey === 'distance'
      ) {
        triesGained.shielding = (triesGained.shielding ?? 0) + 1;
      }
    }
  }
  void blockedHits;
  // Magic level: 1 try per ~5 spells cast, capped to 1 per fight. Knights
  // and paladins effectively earn close to zero magic tries while hunting,
  // mages still grind it slowly.
  if (spellsCast > 0) {
    const magicTries = Math.floor(spellsCast / 5);
    if (magicTries > 0) {
      triesGained.magic = (triesGained.magic ?? 0) + magicTries;
    } else if (rng() < 0.15) {
      triesGained.magic = (triesGained.magic ?? 0) + 1;
    }
  }
  // weaponHits is intentionally unused — kept for potential future telemetry.
  void weaponHits;

  return {
    rounds: round,
    damageDealt,
    damageTaken,
    killed,
    triesGained,
    manaSpent,
  };
}

export interface SimulateHuntInput {
  character: HuntCharacterSnapshot;
  place: HuntPlaceSnapshot;
  durationMinutes: number;
  seed: number;
  lootbag?: { enabled: boolean };
  /** PvE XP multiplier from Premium/boosts — arena must never set this. */
  pveXpMultiplier?: number;
  /** Multiplier applied to gold drops & loot stack counts after rolls. */
  pveLootMultiplier?: number;
  /** Extra cooldown decay per hunt combat round while Premium (PvE only). Default 1. */
  cooldownDecayMultiplier?: number;
}

export function simulateHunt(input: SimulateHuntInput): HuntSessionResult {
  const { character, place, durationMinutes, seed } = input;
  const lootbagEnabled = input.lootbag?.enabled === true;
  const pveXpMultiplier = Math.max(1, input.pveXpMultiplier ?? 1);
  const pveLootMultiplier = Math.max(1, input.pveLootMultiplier ?? 1);
  const cooldownDecayMultiplier = Math.max(1, input.cooldownDecayMultiplier ?? 1);
  const rng = makeRng(seed);
  const totalSeconds = Math.max(60, durationMinutes * 60);

  const regen = vocationRegen(character.vocation);
  const startHp = maxHp(character.vocation, character.level);
  const startMp = maxMana(character.vocation, character.level);
  const player: PlayerState = {
    hp: startHp,
    mp: startMp,
    maxHp: startHp,
    maxMp: startMp,
    hpRegenPerSec: regen.hp,
    mpRegenPerSec: regen.mp,
    healthPotions: character.healthPotions ?? 0,
    strongHealthPotions: character.strongHealthPotions ?? 0,
    manaPotions: character.manaPotions ?? 0,
    potionCooldown: 0,
    potionsHealthUsed: 0,
    potionsStrongHealthUsed: 0,
    potionsManaUsed: 0,
    outOfHealthWarned: false,
    outOfManaWarned: false,
    runes: {
      ih:  character.runes?.ih  ?? 0,
      uh:  character.runes?.uh  ?? 0,
      hmm: character.runes?.hmm ?? 0,
      sd:  character.runes?.sd  ?? 0,
      gfb: character.runes?.gfb ?? 0,
    },
    runesUsed: { ih: 0, uh: 0, hmm: 0, sd: 0, gfb: 0 },
    runeCooldown: 0,
  };

  const log: HuntLogEntry[] = [];
  const skillTries: Record<string, number> = {};
  const loot: Record<string, number> = {};

  let exp = 0;
  let gold = 0;
  let monstersKilled = 0;
  let damageDealt = 0;
  let damageTaken = 0;
  let died = false;
  let t = 0;

  log.push({
    t: 0,
    kind: 'system',
    message: `${character.name} arrives at ${place.name} and unsheathes their weapon.`,
  });
  const estimatedRates = estimateHuntRates(place, character);
  log.push({
    t: 0,
    kind: 'system',
    message: `Estimated pace: ${estimatedRates.expPerHour.toLocaleString()} XP/h and ${estimatedRates.goldPerHour.toLocaleString()} gold/h based on your level, skills and gear.`,
  });
  if (lootbagEnabled) {
    log.push({
      t: 0,
      kind: 'lootbag',
      message: 'You prepare a lootbag for this hunt. Gold drops are slightly better, but delivery is never guaranteed.',
    });
  }

  // Initial walk-in.
  t += 6;

  while (t < totalSeconds && !died) {
    // Walk to next monster. Dense low-danger caves (rotworms, rats) have
    // mobs nearly back-to-back, while high-danger lairs require longer
    // pulls. Walk = max(0, danger - 1) .. danger seconds.
    const walkBase = Math.max(0, place.dangerLevel - 1);
    const walk = walkBase + Math.floor(rng() * 2);
    t += walk;
    // Idle regen during walk.
    player.hp = Math.min(player.maxHp, player.hp + player.hpRegenPerSec * walk);
    player.mp = Math.min(player.maxMp, player.mp + player.mpRegenPerSec * walk);
    if (t >= totalSeconds) break;

    const monster = pickWeighted(place.monsters, rng);

    // Level mismatch makes monsters meaner. Anything > 15 levels above the
    // recommended ceiling is dangerous, < 5 below recommended floor is trivial.
    const fight = fightOneMonster(character, player, monster, rng, log, t, {
      cooldownDecayMultiplier,
    });
    t += fight.rounds * 2;
    damageDealt += fight.damageDealt;
    damageTaken += fight.damageTaken;
    for (const [k, v] of Object.entries(fight.triesGained))
      skillTries[k] = (skillTries[k] ?? 0) + v;

    if (player.hp <= 0) {
      died = true;
      log.push({
        t,
        kind: 'death',
        message: `You have been slain by the ${monster.name}!`,
        monsterId: monster.id,
      });
      break;
    }

    if (fight.killed) {
      monstersKilled++;
      const killXp = Math.floor(monster.exp * pveXpMultiplier);
      exp += killXp;
      log.push({
        t,
        kind: 'kill',
        message: `You killed the ${monster.name}. (+${killXp} exp)`,
        damage: killXp,
        monsterId: monster.id,
      });

      // Roll loot.
      let goldDrop = rollGoldForKill(monster, place, rng);
      if (lootbagEnabled) {
        goldDrop =
          goldDrop > 0
            ? Math.floor(goldDrop * 1.08)
            : rng() < 0.25
              ? Math.max(1, Math.floor(monster.exp * 0.18 + rng() * (monster.exp * 0.12 + 3)))
              : 0;
      }
      if (goldDrop > 0) {
        goldDrop = Math.max(0, Math.floor(goldDrop * pveLootMultiplier));
        gold += goldDrop;
        log.push({
          t,
          kind: 'loot',
          message: `Loot of ${monster.name}: ${goldDrop} gold coins.`,
          damage: goldDrop,
          monsterId: monster.id,
        });
      }
      const drops = rollLootDrops(place.loot[monster.id] ?? [], rng);
      for (const [itemId, qty] of Object.entries(drops)) {
        const scaled = Math.max(0, Math.floor(qty * pveLootMultiplier));
        if (scaled <= 0) continue;
        loot[itemId] = (loot[itemId] ?? 0) + scaled;
        log.push({
          t,
          kind: 'loot',
          message: `Loot of ${monster.name}: ${scaled}x ${itemId.replace(/_/g, ' ')}.`,
          monsterId: monster.id,
        });
      }
    }

    // Post-fight idle / regen — 0-2 sec normal loot pickup. Casters self-rest
    // longer when below 60% HP or 25% MP (kite-and-recover playstyle).
    const isCaster = character.vocation === 'sorcerer' || character.vocation === 'druid';
    const lowHp = player.hp < player.maxHp * 0.6;
    const lowMp = player.mp < player.maxMp * 0.25;
    let idle = Math.floor(rng() * 3);
    if (isCaster && (lowHp || lowMp)) {
      // Calculate how long we'd need to top up to comfortable thresholds.
      const hpDeficit = Math.max(0, player.maxHp * 0.85 - player.hp);
      const mpDeficit = Math.max(0, player.maxMp * 0.7 - player.mp);
      const restHp = player.hpRegenPerSec > 0 ? Math.ceil(hpDeficit / player.hpRegenPerSec) : 0;
      const restMp = player.mpRegenPerSec > 0 ? Math.ceil(mpDeficit / player.mpRegenPerSec) : 0;
      idle = Math.min(60, Math.max(idle, restHp, restMp));
    }
    t += idle;
    player.hp = Math.min(player.maxHp, player.hp + player.hpRegenPerSec * idle);
    player.mp = Math.min(player.maxMp, player.mp + player.mpRegenPerSec * idle);
  }

  if (died) {
    // No hunt rewards: kill XP / gold / loot / session skill tries are voided.
    // Death penalty: % of total XP (DB total + anything earned this hunt before death).
    const totalXpAtDeath = character.experience + exp;
    const { newExperience, experienceLost } = computeExperienceAfterHuntDeath(totalXpAtDeath);
    const expLost = experienceLost;
    log.push({
      t,
      kind: 'system',
      message: `You wake up at the temple. ${expLost.toLocaleString()} experience lost.`,
    });
    log.push({
      t,
      kind: 'system',
      message:
        'You gain no XP or gold from this hunt. Your combat skill levels shrink — the temple cannot restore what experience taught your muscles.',
    });
    const lootbag = lootbagEnabled
      ? {
          enabled: true,
          success: false,
          bonusGold: 0,
          message: 'Your lootbag was lost when you died.',
        }
      : undefined;
    return {
      expGained: 0,
      goldGained: 0,
      monstersKilled,
      damageDealt,
      damageTaken,
      died: true,
      expLost,
      experienceAfterDeath: newExperience,
      loot: {},
      log,
      skillTries: {},
      finalHp: Math.max(0, Math.floor(player.hp)),
      finalMp: Math.floor(player.mp),
      totalSeconds: Math.min(t, totalSeconds),
      potionsConsumed: {
        health: player.potionsHealthUsed,
        strongHealth: player.potionsStrongHealthUsed,
        mana: player.potionsManaUsed,
      },
      potionsRemaining: {
        health: player.healthPotions,
        strongHealth: player.strongHealthPotions,
        mana: player.manaPotions,
      },
      runesConsumed: { ...player.runesUsed },
      runesRemaining: { ...player.runes },
      lootbag,
    };
  }

  let lootbag: LootbagResult | undefined;
  if (lootbagEnabled) {
    const success = rng() < 0.3;
    const baseBonus = Math.max(25, Math.floor(gold * (0.18 + rng() * 0.22)));
    const bonusGold = success ? baseBonus : 0;
    if (success) {
      gold += bonusGold;
    }
    lootbag = {
      enabled: true,
      success,
      bonusGold,
      message: success
        ? `You successfully delivered the lootbag to the depot and sold it! +${bonusGold.toLocaleString()} extra gold`
        : 'Your lootbag was stolen by another player.',
    };
    log.push({
      t: Math.min(t, totalSeconds),
      kind: 'lootbag',
      message: lootbag.message,
      damage: bonusGold,
    });
  }

  log.push({
    t: Math.min(t, totalSeconds),
    kind: 'system',
    message: `Hunt complete. ${monstersKilled} kills, ${exp.toLocaleString()} XP, ${gold.toLocaleString()} gold.`,
  });

  return {
    expGained: exp,
    goldGained: gold,
    monstersKilled,
    damageDealt,
    damageTaken,
    died: false,
    expLost: 0,
    loot,
    log,
    skillTries,
    finalHp: Math.max(0, Math.floor(player.hp)),
    finalMp: Math.floor(player.mp),
    totalSeconds: Math.min(t, totalSeconds),
    potionsConsumed: {
      health: player.potionsHealthUsed,
      strongHealth: player.potionsStrongHealthUsed,
      mana: player.potionsManaUsed,
    },
    potionsRemaining: {
      health: player.healthPotions,
      strongHealth: player.strongHealthPotions,
      mana: player.manaPotions,
    },
    runesConsumed: { ...player.runesUsed },
    runesRemaining: { ...player.runes },
    lootbag,
  };
}

function activeSkillValue(character: HuntCharacterSnapshot): number {
  return pickWeaponSkill(character).skill;
}

function levelFitFactor(place: HuntPlaceSnapshot, level: number): number {
  if (level < place.recommendedMinLevel) {
    const gap = place.recommendedMinLevel - level;
    return clampNumber(1 - gap * 0.09, 0.25, 0.95);
  }

  if (level > place.recommendedMaxLevel) {
    const over = level - place.recommendedMaxLevel;
    return clampNumber(1 - over * 0.035, 0.45, 1);
  }

  const span = Math.max(1, place.recommendedMaxLevel - place.recommendedMinLevel);
  const pos = (level - place.recommendedMinLevel) / span;
  const sweetSpot = 1 - Math.min(1, Math.abs(pos - 0.4) / 0.65);
  return 0.92 + sweetSpot * 0.13;
}

function skillFitFactor(place: HuntPlaceSnapshot, character: HuntCharacterSnapshot): number {
  const skill = activeSkillValue(character);
  const expected = 18 + place.recommendedMinLevel * 1.25 + place.dangerLevel * 4;
  return clampNumber(skill / expected, 0.55, 1.24);
}

function gearFitFactor(place: HuntPlaceSnapshot, character: HuntCharacterSnapshot): number {
  const eq = character.equipment;
  const weaponPower =
    eq.weaponType === 'wand' || eq.weaponType === 'rod'
      ? ((eq.wandMin ?? 8) + (eq.wandMax ?? 18)) / 2 + character.skills.magic * 0.7
      : eq.weaponAtk + activeSkillValue(character) * 0.28;
  const expectedWeapon = 10 + place.recommendedMinLevel * 0.52 + place.dangerLevel * 4.5;
  const offense = clampNumber(weaponPower / expectedWeapon, 0.58, 1.25);

  const defensePower = eq.shieldDef + eq.armor + character.skills.shielding * 0.32;
  const expectedDefense = 8 + place.recommendedMinLevel * 0.55 + place.dangerLevel * 5;
  const defense = clampNumber(defensePower / expectedDefense, 0.62, 1.16);

  return clampNumber(offense * 0.68 + defense * 0.32, 0.6, 1.22);
}

function vocationFitFactor(place: HuntPlaceSnapshot, character: HuntCharacterSnapshot): number {
  const recommended = place.recommendedVocations;
  let factor = !recommended || recommended.length === 0 ? 1 : recommended.includes(character.vocation) ? 1.08 : 0.92;
  if ((character.vocation === 'sorcerer' || character.vocation === 'druid') && place.dangerLevel >= 3) factor *= 1.04;
  if (character.vocation === 'knight' && place.dangerLevel <= 2) factor *= 1.03;
  if (character.vocation === 'paladin' && place.dangerLevel >= 2) factor *= 1.03;
  return clampNumber(factor, 0.85, 1.14);
}

function survivalFitFactor(place: HuntPlaceSnapshot, character: HuntCharacterSnapshot): number {
  const eq = character.equipment;
  const defensePower = eq.shieldDef + eq.armor + character.skills.shielding * 0.45 + character.level * 0.55;
  const expected = 12 + place.recommendedMinLevel * 0.75 + place.dangerLevel * 8;
  return clampNumber(defensePower / expected, 0.5, 1.15);
}

export function estimateHuntRates(place: HuntPlaceSnapshot, character: HuntCharacterSnapshot): HuntRateEstimate {
  const levelFactor = levelFitFactor(place, character.level);
  const skillFactor = skillFitFactor(place, character);
  const gearFactor = gearFitFactor(place, character);
  const vocationFactor = vocationFitFactor(place, character);
  const survivalFactor = survivalFitFactor(place, character);

  const expMultiplier =
    levelFactor *
    (0.72 + skillFactor * 0.18 + gearFactor * 0.1) *
    vocationFactor *
    (0.84 + survivalFactor * 0.16);
  const expPerHour = Math.max(500, Math.floor(place.baseExpPerHour * clampNumber(expMultiplier, 0.22, 1.18)));

  const profitRatio = 0.28 + place.dangerLevel * 0.045;
  const vocationProfit =
    character.vocation === 'paladin'
      ? 1.14
      : character.vocation === 'knight'
        ? 1.08
        : character.vocation === 'druid' || character.vocation === 'sorcerer'
          ? 0.98
          : 1;
  const profitMultiplier = clampNumber(
    profitRatio * vocationProfit * (0.76 + gearFactor * 0.12 + survivalFactor * 0.12),
    0.18,
    0.78,
  );
  const goldPerHour = Math.min(
    Math.floor(expPerHour * profitMultiplier * SEVEN4_PROFIT_ESTIMATE_SCALE),
    getProfitCapForPlace(place),
  );

  return {
    expPerHour,
    goldPerHour,
    levelFactor,
    skillFactor,
    gearFactor,
    vocationFactor,
    survivalFactor,
  };
}

/** Backwards-compatible simple exp/h estimate for older callers. */
export function estimateExpPerHour(place: HuntPlaceSnapshot, vocation: Vocation, level: number): number {
  return estimateHuntRates(place, {
    id: 'estimate',
    name: 'Estimate',
    vocation,
    level,
    experience: 0,
    skills: { fist: 10, sword: 10, axe: 10, club: 10, distance: 10, shielding: 10, magic: 0 },
    equipment: { weaponAtk: 10, weaponType: 'fist', shieldDef: 0, armor: 0 },
  }).expPerHour;
}

/** Backwards-compatible simple gold/h estimate for older callers. */
export function estimateGoldPerHour(place: HuntPlaceSnapshot, vocation: Vocation, level: number): number {
  return estimateHuntRates(place, {
    id: 'estimate',
    name: 'Estimate',
    vocation,
    level,
    experience: 0,
    skills: { fist: 10, sword: 10, axe: 10, club: 10, distance: 10, shielding: 10, magic: 0 },
    equipment: { weaponAtk: 10, weaponType: 'fist', shieldDef: 0, armor: 0 },
  }).goldPerHour;
}
