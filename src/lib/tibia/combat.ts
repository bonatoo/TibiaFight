/**
 * Auto-resolved Tibia-style PvP combat engine.
 *
 * Pure function: takes two combatant snapshots + a seed, returns a deterministic
 * round-by-round battle log. Used by /api/arena/queue server-side and by the
 * client to optionally replay battles.
 */

import { VOCATIONS, maxHp, maxMana, type Vocation } from './vocations';
import { SPELLS, type Spell } from './spells';
import {
  meleeMaxDamage,
  meleeMinDamage,
  rollDamage,
  rollArmorReduction,
  tryBlock,
  rollCritical,
  spellAmount,
  triesToAdvance,
  magicResistMul,
} from './formulas';
import { RUNES, canCastRune, rollRuneAmount, type RuneId } from './runes';

export interface CombatantInput {
  id: string;
  name: string;
  vocation: Vocation;
  level: number;
  hp: number;
  mana: number;
  skills: {
    fist: number;
    sword: number;
    axe: number;
    club: number;
    distance: number;
    shielding: number;
    magic: number;
  };
  /** Equipped item bonuses, already aggregated. */
  equipment: {
    weaponAtk: number;
    weaponType: 'sword' | 'axe' | 'club' | 'distance' | 'wand' | 'rod' | 'fist';
    shieldDef: number;
    armor: number;
    /** For wands/rods: fixed min/max damage range overriding melee formula. */
    wandMin?: number;
    wandMax?: number;
  };
  /** Number of strong health potions in inventory. */
  healthPotions: number;
  /** Number of strong mana potions in inventory. */
  manaPotions: number;
  /** Filled rune charges in inventory, by rune id. Optional: defaults to 0. */
  runes?: Partial<Record<RuneId, number>>;
}

export type RoundEntryKind =
  | 'attack_hit'
  | 'attack_block'
  | 'attack_miss'
  | 'spell_damage'
  | 'spell_heal'
  | 'spell_buff'
  | 'potion_health'
  | 'potion_mana'
  | 'rune_heal'
  | 'rune_damage'
  | 'regen'
  | 'system';

export interface RoundEntry {
  round: number;
  actor?: string;
  target?: string;
  kind: RoundEntryKind;
  message: string;
  amount?: number;
  crit?: boolean;
  hpAfter?: { [combatantId: string]: number };
  manaAfter?: { [combatantId: string]: number };
  /** Passive arena regen applied after the round (Tibia 7.4-style rates). */
  regen?: { hp: number; mp: number };
}

export interface BattleResult {
  winnerId: string | null; // null = draw / timeout
  rounds: RoundEntry[];
  finalHp: { [id: string]: number };
  finalMana: { [id: string]: number };
  totalRounds: number;
  skillGains: { [id: string]: { [skill: string]: number } };
  /** Runes consumed by each combatant during the fight. */
  runesUsed: { [id: string]: Partial<Record<RuneId, number>> };
}

const MAX_ROUNDS = 35;

/**
 * One arena round ≈ 2s real time → 30 rounds per minute. Tibia 7.4-style
 * offline regen rates (per real minute) use promoted vocation numbers for
 * better arena sustain: Elite Knight / Royal Paladin / Master Sorcerer /
 * Elder Druid.
 */
const ARENA_SECONDS_PER_ROUND = 2;
const ARENA_ROUNDS_PER_MINUTE = 60 / ARENA_SECONDS_PER_ROUND; // 30

/** HP and mana regenerated per *real* minute at these rates (then /30 per round). */
const ARENA_REGEN_PER_MINUTE: Record<Vocation, { hp: number; mp: number }> = {
  knight: { hp: 15, mp: 5 },
  paladin: { hp: 10, mp: 10 },
  sorcerer: { hp: 5, mp: 15 },
  druid: { hp: 5, mp: 15 },
};

/** Mulberry32 deterministic PRNG. */
export function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface RuntimeState {
  input: CombatantInput;
  hp: number;
  mp: number;
  maxHp: number;
  maxMp: number;
  cooldowns: Map<string, number>;
  buffMeleeBonus: number; // % melee bonus (unused in 7.4 spellbook; reserved)
  buffRoundsLeft: number;
  skillTries: { [skill: string]: number };
  runes: Record<RuneId, number>;
  runesUsed: Record<RuneId, number>;
  runeCooldown: number; // shared 1-round cooldown between rune uses
  /** Fractional HP/mana from passive regen; floored when ≥1. */
  regenHpAcc: number;
  regenMpAcc: number;
}

function createRuntime(input: CombatantInput): RuntimeState {
  const src = input.runes ?? {};
  const runes: Record<RuneId, number> = {
    ih_rune: src.ih_rune ?? 0,
    uh_rune: src.uh_rune ?? 0,
    hmm_rune: src.hmm_rune ?? 0,
    sd_rune: src.sd_rune ?? 0,
    gfb_rune: src.gfb_rune ?? 0,
  };
  return {
    input,
    hp: input.hp,
    mp: input.mana,
    maxHp: maxHp(input.vocation, input.level),
    maxMp: maxMana(input.vocation, input.level),
    cooldowns: new Map(),
    buffMeleeBonus: 0,
    buffRoundsLeft: 0,
    skillTries: {},
    runes,
    runesUsed: { ih_rune: 0, uh_rune: 0, hmm_rune: 0, sd_rune: 0, gfb_rune: 0 },
    runeCooldown: 0,
    regenHpAcc: 0,
    regenMpAcc: 0,
  };
}

function meleeSkill(state: RuntimeState): { skill: number; key: 'sword' | 'axe' | 'club' | 'distance' | 'fist' } {
  const wt = state.input.equipment.weaponType;
  if (wt === 'wand' || wt === 'rod') return { skill: state.input.skills.fist, key: 'fist' };
  if (wt === 'fist') return { skill: state.input.skills.fist, key: 'fist' };
  return { skill: state.input.skills[wt], key: wt };
}

function pickSpell(state: RuntimeState, enemy: RuntimeState): Spell | null {
  const v = state.input.vocation;
  const list = SPELLS[v];
  const hpPct = state.hp / state.maxHp;
  const mpPct = state.mp / state.maxMp;
  const enemyHpPct = enemy.hp / enemy.maxHp;

  const ready = (s: Spell) => state.mp >= s.manaCost && (state.cooldowns.get(s.id) ?? 0) <= 0;
  const healsReady = list.filter((s) => s.target === 'self' && s.element === 'healing' && ready(s));
  /** Strongest heal first — for panic / near-death. */
  const healsPanic = [...healsReady].sort(
    (a, b) => b.formula.base + b.formula.mlMul * 10 - (a.formula.base + a.formula.mlMul * 10),
  );
  /** Cheapest mana first — for mid-fight sustain without burning UH. */
  const healsMid = [...healsReady].sort((a, b) => a.manaCost - b.manaCost);

  const offensive = list
    .filter((s) => s.target === 'enemy' && ready(s))
    .sort((a, b) => b.formula.base + b.formula.mlMul * 10 - (a.formula.base + a.formula.mlMul * 10));

  // Per-vocation emergency heal thresholds.
  const panicHp = v === 'knight' ? 0.2 : v === 'paladin' ? 0.35 : 0.4;

  // 1. Always heal in true emergency (strongest heal).
  if (hpPct < panicHp && healsPanic.length > 0) return healsPanic[0];

  // 2. Knight: Light Healing when moderately hurt, else Berserk if not finish-off range, else melee.
  if (v === 'knight') {
    if (hpPct < 0.55 && mpPct > 0.35 && healsMid.length > 0) return healsMid[0];
    const berserk = offensive.find((s) => s.id === 'berserk');
    if (berserk && enemyHpPct > 0.35) return berserk;
    return null;
  }

  // 3. Sorcerer (and any vocation with offensive spells): attack while mana allows.
  if (mpPct > 0.2 && offensive.length > 0) return offensive[0];

  // 4. Mid heal when hurt — prefer cheaper spells (exura before exura vita).
  if (hpPct < 0.55 && mpPct > 0.35 && healsMid.length > 0) return healsMid[0];

  return null; // fall through to weapon attack
}

function resolveAttack(
  attacker: RuntimeState,
  defender: RuntimeState,
  rng: () => number,
  round: number,
  log: RoundEntry[],
) {
  const eq = attacker.input.equipment;
  const { skill, key } = meleeSkill(attacker);
  let min: number;
  let max: number;

  if (eq.weaponType === 'wand' || eq.weaponType === 'rod') {
    min = eq.wandMin ?? 8;
    max = eq.wandMax ?? 18;
  } else {
    min = meleeMinDamage(attacker.input.level);
    max = meleeMaxDamage(eq.weaponAtk || 7, skill, attacker.input.level, 'balanced');
  }

  let dmg = rollDamage(min, max, rng);
  if (attacker.buffRoundsLeft > 0) {
    dmg = Math.floor(dmg * (1 + attacker.buffMeleeBonus));
  }
  const critRoll = rollCritical(dmg, rng);
  dmg = critRoll.dmg;

  const block = tryBlock(
    defender.input.equipment.shieldDef,
    defender.input.skills.shielding,
    defender.input.level,
    'balanced',
    dmg,
    rng,
  );

  if (block.blocked) {
    log.push({
      round,
      actor: attacker.input.id,
      target: defender.input.id,
      kind: 'attack_block',
      message: `${attacker.input.name} attacks but ${defender.input.name} blocks the hit with the shield.`,
    });
    addWeaponTry(attacker, key);
    return;
  }

  // Armor reduction
  const reduction = rollArmorReduction(defender.input.equipment.armor, rng);
  const finalDmg = Math.max(0, block.reduced - reduction);

  if (finalDmg <= 0) {
    log.push({
      round,
      actor: attacker.input.id,
      target: defender.input.id,
      kind: 'attack_miss',
      message: `${attacker.input.name}'s attack glances off ${defender.input.name}'s armor.`,
    });
    addWeaponTry(attacker, key);
    return;
  }

  defender.hp = Math.max(0, defender.hp - finalDmg);
  log.push({
    round,
    actor: attacker.input.id,
    target: defender.input.id,
    kind: 'attack_hit',
    crit: critRoll.crit,
    amount: finalDmg,
    message: `${attacker.input.name} hits ${defender.input.name} for ${finalDmg} ${key === 'distance' ? 'distance' : 'physical'} damage${critRoll.crit ? ' (critical!)' : ''}.`,
    hpAfter: { [defender.input.id]: defender.hp },
  });

  addWeaponTry(attacker, key);
}

function resolveSpell(
  caster: RuntimeState,
  enemy: RuntimeState,
  spell: Spell,
  rng: () => number,
  round: number,
  log: RoundEntry[],
) {
  caster.mp -= spell.manaCost;
  caster.cooldowns.set(spell.id, spell.cooldownRounds);

  if (spell.target === 'self' && spell.element === 'healing') {
    const amount = spellAmount(spell.formula, caster.input.skills.magic, caster.input.level, rng);
    const before = caster.hp;
    caster.hp = Math.min(caster.maxHp, caster.hp + amount);
    log.push({
      round,
      actor: caster.input.id,
      target: caster.input.id,
      kind: 'spell_heal',
      amount: caster.hp - before,
      message: `${caster.input.name} casts "${spell.words}" and heals for ${caster.hp - before} HP.`,
      hpAfter: { [caster.input.id]: caster.hp },
      manaAfter: { [caster.input.id]: caster.mp },
    });
    addTry(caster, 'magic');
    return;
  }

  // Enemy-target damage spell
  const amount = spellAmount(spell.formula, caster.input.skills.magic, caster.input.level, rng);
  const reduction = rollArmorReduction(Math.floor(enemy.input.equipment.armor / 2), rng); // armor reduces magic less
  // Magic resist only mitigates true magical damage. Physical spells (e.g.
  // paladin spear, knight Berserk) ignore plate's elemental resistance.
  const isMagical = spell.element !== 'physical' && spell.element !== 'healing';
  const resistMul = isMagical ? magicResistMul(enemy.input.vocation) : 1.0;
  const afterResist = Math.floor(amount * resistMul);
  const finalDmg = Math.max(1, afterResist - reduction);
  enemy.hp = Math.max(0, enemy.hp - finalDmg);
  log.push({
    round,
    actor: caster.input.id,
    target: enemy.input.id,
    kind: 'spell_damage',
    amount: finalDmg,
    message: `${caster.input.name} casts "${spell.words}" on ${enemy.input.name} for ${finalDmg} ${spell.element} damage.`,
    hpAfter: { [enemy.input.id]: enemy.hp },
    manaAfter: { [caster.input.id]: caster.mp },
  });
  addTry(caster, 'magic');
}

/**
 * Pre-action: if the player is low on HP and carries a healing rune, pop it.
 * Priority mirrors the hunting sim: UH at <25% HP, IH at <45% HP.
 * Shares a 1-round cooldown with attack runes — matches classic Tibia rune
 * delay — so runes can't be spammed but still beat potion math in emergencies.
 */
function maybeUseHealRune(state: RuntimeState, round: number, log: RoundEntry[], rng: () => number): boolean {
  if (state.runeCooldown > 0) return false;
  const pct = state.hp / state.maxHp;
  const ml = state.input.skills.magic;
  let runeId: RuneId | null = null;
  if (pct < 0.25 && state.runes.uh_rune > 0 && canCastRune(RUNES.uh_rune, ml)) runeId = 'uh_rune';
  else if (pct < 0.45 && state.runes.ih_rune > 0 && canCastRune(RUNES.ih_rune, ml)) runeId = 'ih_rune';
  if (!runeId) return false;

  const rune = RUNES[runeId];
  const amount = rollRuneAmount(rune, state.input.level, rng, ml);
  const before = state.hp;
  state.hp = Math.min(state.maxHp, state.hp + amount);
  state.runes[runeId] -= 1;
  state.runesUsed[runeId] += 1;
  state.runeCooldown = 1;
  log.push({
    round,
    actor: state.input.id,
    target: state.input.id,
    kind: 'rune_heal',
    amount: state.hp - before,
    message: `${state.input.name} uses ${rune.name} rune and heals for ${state.hp - before} HP.`,
    hpAfter: { [state.input.id]: state.hp },
  });
  return true;
}

/**
 * Offensive rune AI. Only fires against worthwhile targets (enemy HP > 35%
 * of its max) so a stockpile of SDs isn't blown on a 20-HP finish-off.
 * Vocation preference reflects Tibia 7.4 usage patterns:
 *   sorcerer → SD > HMM > GFB    (classic caster arsenal)
 *   druid    → HMM > GFB         (no SD access in 7.4)
 *   paladin  → HMM               (splash purchase only)
 *   knight   → HMM               (almost never but allowed)
 * Returns damage dealt (0 means nothing happened).
 */
function maybeUseAttackRune(
  attacker: RuntimeState,
  defender: RuntimeState,
  round: number,
  log: RoundEntry[],
  rng: () => number,
): number {
  if (attacker.runeCooldown > 0) return 0;
  const enemyPct = defender.hp / defender.maxHp;
  if (enemyPct < 0.35) return 0;

  const order: RuneId[] =
    attacker.input.vocation === 'sorcerer'
      ? ['sd_rune', 'hmm_rune', 'gfb_rune']
      : attacker.input.vocation === 'druid'
        ? ['hmm_rune', 'gfb_rune']
        : ['hmm_rune'];

  const ml = attacker.input.skills.magic;
  let runeId: RuneId | null = null;
  for (const id of order) {
    if (attacker.runes[id] > 0 && canCastRune(RUNES[id], ml)) {
      runeId = id;
      break;
    }
  }
  if (!runeId) return 0;

  // Stochastic use: ~55% chance to fire per opportunity so runes aren't burned
  // in a single volley. Sorcerers pop SDs a bit more eagerly.
  const fireChance = runeId === 'sd_rune' ? 0.7 : 0.55;
  if (rng() > fireChance) return 0;

  const rune = RUNES[runeId];
  const raw = rollRuneAmount(rune, attacker.input.level, rng, ml);
  // Runes are pure magical damage: armor halves effect, magic resist applies.
  const reduction = rollArmorReduction(Math.floor(defender.input.equipment.armor / 2), rng);
  const afterResist = Math.floor(raw * magicResistMul(defender.input.vocation));
  const finalDmg = Math.max(1, afterResist - reduction);
  defender.hp = Math.max(0, defender.hp - finalDmg);

  attacker.runes[runeId] -= 1;
  attacker.runesUsed[runeId] += 1;
  attacker.runeCooldown = 1;

  log.push({
    round,
    actor: attacker.input.id,
    target: defender.input.id,
    kind: 'rune_damage',
    amount: finalDmg,
    message: `${attacker.input.name} hurls a ${rune.name} rune at ${defender.input.name} for ${finalDmg} damage.`,
    hpAfter: { [defender.input.id]: defender.hp },
  });
  return finalDmg;
}

function maybeUsePotion(state: RuntimeState, round: number, log: RoundEntry[], rng: () => number): boolean {
  const hpPct = state.hp / state.maxHp;
  if (hpPct < 0.35 && state.input.healthPotions > 0) {
    const heal = 100 + Math.floor(rng() * 101);
    state.hp = Math.min(state.maxHp, state.hp + heal);
    state.input.healthPotions -= 1;
    log.push({
      round,
      actor: state.input.id,
      kind: 'potion_health',
      amount: heal,
      message: `${state.input.name} drinks a Strong Health Potion and heals ${heal} HP.`,
      hpAfter: { [state.input.id]: state.hp },
    });
    return true;
  }
  if (state.mp / state.maxMp < 0.2 && state.input.manaPotions > 0) {
    const restore = 80 + Math.floor(rng() * 81);
    state.mp = Math.min(state.maxMp, state.mp + restore);
    state.input.manaPotions -= 1;
    log.push({
      round,
      actor: state.input.id,
      kind: 'potion_mana',
      amount: restore,
      message: `${state.input.name} drinks a Strong Mana Potion and restores ${restore} mana.`,
      manaAfter: { [state.input.id]: state.mp },
    });
    return true;
  }
  return false;
}

function addTry(state: RuntimeState, skill: string) {
  state.skillTries[skill] = (state.skillTries[skill] ?? 0) + 1;
}

/**
 * Award a weapon-skill try and, for sword/axe/club/distance, an identical
 * Shielding try in parallel (Tibia 7.4-style). Fist attacks do NOT train
 * Shielding.
 */
function addWeaponTry(state: RuntimeState, key: 'sword' | 'axe' | 'club' | 'distance' | 'fist') {
  addTry(state, key);
  if (key === 'sword' || key === 'axe' || key === 'club' || key === 'distance') {
    addTry(state, 'shielding');
  }
}

function tickCooldowns(state: RuntimeState) {
  for (const [k, v] of state.cooldowns) {
    if (v > 0) state.cooldowns.set(k, v - 1);
  }
  if (state.buffRoundsLeft > 0) state.buffRoundsLeft -= 1;
  if (state.runeCooldown > 0) state.runeCooldown -= 1;
}

/**
 * Tibia-style passive HP/MP regen at end of each full round (both fighters
 * have acted). Uses fractional accumulator so 0.5 HP/min style ticks average
 * correctly over long fights.
 */
function applyPassiveRegen(state: RuntimeState, round: number, log: RoundEntry[]) {
  if (state.hp <= 0) return;
  const rates = ARENA_REGEN_PER_MINUTE[state.input.vocation];
  state.regenHpAcc += rates.hp / ARENA_ROUNDS_PER_MINUTE;
  state.regenMpAcc += rates.mp / ARENA_ROUNDS_PER_MINUTE;

  const hpWant = Math.floor(state.regenHpAcc);
  state.regenHpAcc -= hpWant;
  const mpWant = Math.floor(state.regenMpAcc);
  state.regenMpAcc -= mpWant;

  const hpRoom = state.maxHp - state.hp;
  const mpRoom = state.maxMp - state.mp;
  const actualHp = Math.min(hpWant, hpRoom);
  const actualMp = Math.min(mpWant, mpRoom);
  // Spill back when already topped off so regen "banks" across rounds.
  state.regenHpAcc += hpWant - actualHp;
  state.regenMpAcc += mpWant - actualMp;

  if (actualHp <= 0 && actualMp <= 0) return;

  state.hp += actualHp;
  state.mp += actualMp;

  const parts: string[] = [];
  if (actualHp > 0) parts.push(`${actualHp} HP`);
  if (actualMp > 0) parts.push(`${actualMp} mana`);
  log.push({
    round,
    actor: state.input.id,
    kind: 'regen',
    message: `${state.input.name} regenerates ${parts.join(' and ')}.`,
    regen: { hp: actualHp, mp: actualMp },
    hpAfter: actualHp > 0 ? { [state.input.id]: state.hp } : undefined,
    manaAfter: actualMp > 0 ? { [state.input.id]: state.mp } : undefined,
  });
}

export function runBattle(a: CombatantInput, b: CombatantInput, seed?: number): BattleResult {
  const rng = makeRng(seed ?? Math.floor(Math.random() * 1e9));
  const A = createRuntime(a);
  const B = createRuntime(b);
  const log: RoundEntry[] = [];

  log.push({
    round: 0,
    kind: 'system',
    message: `${a.name} (${VOCATIONS[a.vocation].name} lvl ${a.level}) enters the arena against ${b.name} (${VOCATIONS[b.vocation].name} lvl ${b.level}).`,
    hpAfter: { [a.id]: A.hp, [b.id]: B.hp },
    manaAfter: { [a.id]: A.mp, [b.id]: B.mp },
  });

  let round = 1;
  // Initiative: paladin most agile; sorc/druid tied (cast speed); knight slowest.
  function initBonus(v: Vocation): number {
    return v === 'paladin' ? 5 : v === 'sorcerer' ? 4 : v === 'druid' ? 4 : 1;
  }
  const aFirst =
    a.level + initBonus(a.vocation) + rng() * 3 >= b.level + initBonus(b.vocation) + rng() * 3;

  for (round = 1; round <= MAX_ROUNDS; round++) {
    const order = aFirst ? [A, B] : [B, A];
    for (const state of order) {
      if (A.hp <= 0 || B.hp <= 0) break;
      const enemy = state === A ? B : A;

      // 1a) emergency heal rune (cheaper cast than a spell heal and survives
      //     mana droughts). Free action, matches hunt sim priority.
      maybeUseHealRune(state, round, log, rng);

      // 1b) potion — drinking a potion is a free action (matches real Tibia).
      maybeUsePotion(state, round, log, rng);

      // 2a) offensive rune (replaces this round's action if it fires).
      const runeDmg = maybeUseAttackRune(state, enemy, round, log, rng);
      if (runeDmg > 0) continue;

      // 2b) spell
      const spell = pickSpell(state, enemy);
      if (spell) {
        resolveSpell(state, enemy, spell, rng, round, log);
        continue;
      }

      // 3) attack
      resolveAttack(state, enemy, rng, round, log);
    }

    tickCooldowns(A);
    tickCooldowns(B);
    if (A.hp > 0) applyPassiveRegen(A, round, log);
    if (B.hp > 0) applyPassiveRegen(B, round, log);

    if (A.hp <= 0 || B.hp <= 0) break;
  }

  let winnerId: string | null = null;
  if (A.hp <= 0 && B.hp <= 0) winnerId = null;
  else if (A.hp <= 0) winnerId = b.id;
  else if (B.hp <= 0) winnerId = a.id;
  else {
    // Timeout: highest remaining HP %.
    const aPct = A.hp / A.maxHp;
    const bPct = B.hp / B.maxHp;
    winnerId = aPct >= bPct ? a.id : b.id;
    log.push({
      round,
      kind: 'system',
      message: 'The arena bell tolls — round limit reached. Victory awarded to whoever has the most life.',
    });
  }

  log.push({
    round,
    kind: 'system',
    message: winnerId === null ? 'A draw — both warriors collapse simultaneously.' : `${winnerId === a.id ? a.name : b.name} stands victorious!`,
  });

  return {
    winnerId,
    rounds: log,
    finalHp: { [a.id]: A.hp, [b.id]: B.hp },
    finalMana: { [a.id]: A.mp, [b.id]: B.mp },
    totalRounds: Math.min(round, MAX_ROUNDS),
    skillGains: { [a.id]: A.skillTries, [b.id]: B.skillTries },
    runesUsed: { [a.id]: A.runesUsed, [b.id]: B.runesUsed },
  };
}

/** Helper: convert raw skill tries to actual skill increases using vocation factors. */
export function applySkillTries(
  vocation: Vocation,
  currentSkills: Record<string, number>,
  currentTries: Record<string, number>,
  newTries: Record<string, number>,
): { skills: Record<string, number>; tries: Record<string, number> } {
  const out = { ...currentSkills };
  const tries = { ...currentTries };
  for (const [skill, count] of Object.entries(newTries)) {
    if (count <= 0) continue;
    tries[skill] = (tries[skill] ?? 0) + count;
    let needed = triesToAdvance(skill as never, vocation, out[skill] ?? 10);
    while (tries[skill] >= needed) {
      tries[skill] -= needed;
      out[skill] = (out[skill] ?? 10) + 1;
      needed = triesToAdvance(skill as never, vocation, out[skill]);
    }
  }
  return { skills: out, tries };
}
