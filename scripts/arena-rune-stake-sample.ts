/**
 * Validates the new Tibia 7.4 rune behavior in arena PvP:
 *   1. Authentic damage / heal formulas with magic-level scaling.
 *   2. minMagicLevel gating (low-ML characters can't fire SD/UH/etc.).
 *   3. Demonstrates rune-stake math: runes consumed by both sides + the
 *      loser's unused stockpile.
 *
 * The DB transfer (winner takes loser's unused) lives in battle-service and
 * needs Supabase to actually verify; here we exercise the engine and print
 * the snapshot/used numbers a real PvP fight would feed into the transfer.
 */

import { runBattle, type CombatantInput } from '../src/lib/tibia/combat';
import type { Vocation } from '../src/lib/tibia/vocations';
import { maxHp, maxMana } from '../src/lib/tibia/vocations';
import { RUNES, rollRuneAmount, canCastRune } from '../src/lib/tibia/runes';

type RuneKit = NonNullable<CombatantInput['runes']>;

function mk(id: string, vocation: Vocation, level: number, ml: number, runes: RuneKit = {}): CombatantInput {
  const isCaster = vocation === 'sorcerer' || vocation === 'druid';
  return {
    id,
    name: id,
    vocation,
    level,
    hp: maxHp(vocation, level),
    mana: maxMana(vocation, level),
    skills: {
      fist: 10, sword: 70, axe: 40, club: 40,
      distance: vocation === 'paladin' ? 75 : 10,
      shielding: vocation === 'knight' ? 75 : 50,
      magic: ml,
    },
    equipment: {
      weaponAtk: isCaster ? 10 : 38,
      weaponType: isCaster ? 'wand' : vocation === 'paladin' ? 'distance' : 'sword',
      shieldDef: isCaster ? 4 : 14,
      armor: vocation === 'knight' ? 14 : vocation === 'paladin' ? 10 : 7,
      wandMin: isCaster ? 18 : undefined,
      wandMax: isCaster ? 34 : undefined,
    },
    healthPotions: 4,
    manaPotions: isCaster ? 6 : 0,
    runes,
  };
}

function showFormulas() {
  console.log('=== Tibia 7.4 rune formulas (avg of 1000 rolls) ===');
  const seed = (() => { let s = 1; return () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x80000000; }; })();
  for (const ml of [0, 5, 15, 30, 60, 80]) {
    const samples = (rune: typeof RUNES.uh_rune) => {
      let sum = 0;
      for (let i = 0; i < 1000; i++) sum += rollRuneAmount(rune, 50, seed, ml);
      return Math.round(sum / 1000);
    };
    console.log(
      `  ml=${String(ml).padStart(2)}  IH=${samples(RUNES.ih_rune)}  UH=${samples(RUNES.uh_rune)}  ` +
      `HMM=${samples(RUNES.hmm_rune)}  GFB=${samples(RUNES.gfb_rune)}  SD=${samples(RUNES.sd_rune)}`,
    );
  }
  console.log('\n=== Min magic level gates ===');
  for (const id of ['ih_rune', 'uh_rune', 'hmm_rune', 'gfb_rune', 'sd_rune'] as const) {
    const r = RUNES[id];
    console.log(`  ${r.name.padEnd(22)} requires ml >= ${r.minMagicLevel}`);
  }
  console.log();
}

function showGating() {
  console.log('=== Magic-level gate test: knight ml=10 vs sorcerer ml=20, both stocked with SDs ===');
  const knight = mk('Knight', 'knight', 50, 10, { sd_rune: 4, uh_rune: 3 });
  const sorc = mk('Sorcerer', 'sorcerer', 50, 60, { sd_rune: 4, hmm_rune: 6, uh_rune: 3 });
  // Use canCastRune to confirm SD is gated on the knight.
  console.log(`  Knight (ml ${knight.skills.magic}) can cast SD: ${canCastRune(RUNES.sd_rune, knight.skills.magic)}`);
  console.log(`  Sorcerer (ml ${sorc.skills.magic}) can cast SD: ${canCastRune(RUNES.sd_rune, sorc.skills.magic)}`);
  console.log(`  Knight (ml 10) can cast UH:  ${canCastRune(RUNES.uh_rune, knight.skills.magic)}`);

  let kSdsUsed = 0;
  let sSdsUsed = 0;
  for (let i = 0; i < 200; i++) {
    const r = runBattle(knight, sorc, 7000 + i);
    kSdsUsed += r.runesUsed[knight.id]?.sd_rune ?? 0;
    sSdsUsed += r.runesUsed[sorc.id]?.sd_rune ?? 0;
  }
  console.log(`  Across 200 fights:  knight SDs cast = ${kSdsUsed}  sorc SDs cast = ${sSdsUsed}`);
  console.log(`  (knight SDs should be 0 because ml is below the gate)\n`);
}

function showStakeMath() {
  console.log('=== Rune-stake math (200 fights, sorc vs knight, both stocked) ===');
  const sorcSnap: RuneKit = { sd_rune: 4, hmm_rune: 6, uh_rune: 3, ih_rune: 2 };
  const knightSnap: RuneKit = { uh_rune: 3, ih_rune: 2 };
  const sorc = () => mk('Sorcerer', 'sorcerer', 50, 60, sorcSnap);
  const knight = () => mk('Knight', 'knight', 50, 10, knightSnap);

  let sorcWin = 0;
  let knightWin = 0;
  const stockGivenToSorc: Record<string, number> = {};
  const stockGivenToKnight: Record<string, number> = {};
  const addInto = (target: Record<string, number>, src: Record<string, number>) => {
    for (const [k, v] of Object.entries(src)) target[k] = (target[k] ?? 0) + v;
  };

  for (let i = 0; i < 200; i++) {
    const a = sorc();
    const b = knight();
    const r = runBattle(a, b, 9000 + i);
    const aUsed = (r.runesUsed[a.id] ?? {}) as Record<string, number>;
    const bUsed = (r.runesUsed[b.id] ?? {}) as Record<string, number>;
    const aUnused = computeUnused(sorcSnap, aUsed);
    const bUnused = computeUnused(knightSnap, bUsed);
    if (r.winnerId === a.id) {
      sorcWin++;
      addInto(stockGivenToSorc, bUnused);
    } else if (r.winnerId === b.id) {
      knightWin++;
      addInto(stockGivenToKnight, aUnused);
    }
  }

  console.log(`  Sorcerer wins: ${sorcWin}    Knight wins: ${knightWin}`);
  console.log(`  Average runes the Sorcerer would loot per win:`);
  for (const [k, v] of Object.entries(stockGivenToSorc)) {
    console.log(`    ${k.padEnd(10)} ${(v / Math.max(1, sorcWin)).toFixed(2)} per win   (total ${v})`);
  }
  console.log(`  Average runes the Knight would loot per win:`);
  for (const [k, v] of Object.entries(stockGivenToKnight)) {
    console.log(`    ${k.padEnd(10)} ${(v / Math.max(1, knightWin)).toFixed(2)} per win   (total ${v})`);
  }
}

function computeUnused(snap: Record<string, number>, used: Record<string, number>) {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(snap)) {
    const u = used[k] ?? 0;
    const left = Math.max(0, v - u);
    if (left > 0) out[k] = left;
  }
  return out;
}

function main() {
  showFormulas();
  showGating();
  showStakeMath();
}

main();
