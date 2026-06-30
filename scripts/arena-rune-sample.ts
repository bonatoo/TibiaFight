/**
 * Sample arena duels with rune-carrying combatants.
 *
 * Shows how the new rune AI plays out: compares a sorcerer vs knight at lvl 50
 * with and without runes, and highlights rune-log entries from a handful of
 * deterministic seeds.
 */

import { runBattle, type CombatantInput } from '../src/lib/tibia/combat';
import type { Vocation } from '../src/lib/tibia/vocations';
import { maxHp, maxMana } from '../src/lib/tibia/vocations';

type RuneKit = NonNullable<CombatantInput['runes']>;

function mkCombatant(id: string, vocation: Vocation, level: number, runes: RuneKit = {}): CombatantInput {
  const isCaster = vocation === 'sorcerer' || vocation === 'druid';
  const wType = isCaster ? 'wand' : vocation === 'paladin' ? 'distance' : 'sword';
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
      magic: vocation === 'knight' ? 10 : vocation === 'paladin' ? 15 : 55,
    },
    equipment: {
      weaponAtk: isCaster ? 10 : 38,
      weaponType: wType,
      shieldDef: isCaster ? 4 : 14,
      armor: vocation === 'knight' ? 14 : vocation === 'paladin' ? 10 : 7,
      wandMin: isCaster ? 18 : undefined,
      wandMax: isCaster ? 34 : undefined,
    },
    healthPotions: 6,
    manaPotions: isCaster ? 8 : 0,
    runes,
  };
}

function runSet(label: string, A: () => CombatantInput, B: () => CombatantInput, fights: number) {
  let aWins = 0;
  let bWins = 0;
  let draws = 0;
  const runeUsage: Record<string, number> = {};
  let sampleLog: string[] | null = null;
  let sampleRoundsShown = 0;

  for (let i = 0; i < fights; i++) {
    const a = A();
    const b = B();
    const r = runBattle(a, b, 1000 + i);
    if (r.winnerId === a.id) aWins++;
    else if (r.winnerId === b.id) bWins++;
    else draws++;

    for (const [id, used] of Object.entries(r.runesUsed)) {
      for (const [rune, n] of Object.entries(used as Record<string, number>)) {
        if (!n) continue;
        const key = `${id}:${rune}`;
        runeUsage[key] = (runeUsage[key] ?? 0) + n;
      }
    }

    if (i === 0) {
      sampleLog = r.rounds
        .filter((x) => x.kind === 'rune_heal' || x.kind === 'rune_damage')
        .slice(0, 12)
        .map((x) => `  r${x.round}  ${x.message}`);
      sampleRoundsShown = r.totalRounds;
    }
  }

  const pct = (n: number) => `${((n / fights) * 100).toFixed(1)}%`;
  console.log(`\n=== ${label} (${fights} fights) ===`);
  console.log(`  A wins: ${aWins} (${pct(aWins)})  B wins: ${bWins} (${pct(bWins)})  draws: ${draws}`);
  if (Object.keys(runeUsage).length) {
    console.log(`  total rune uses:`);
    for (const [k, v] of Object.entries(runeUsage).sort((a, b) => b[1] - a[1])) {
      console.log(`    ${k.padEnd(30)} ${v}`);
    }
  } else {
    console.log(`  (no runes used)`);
  }
  if (sampleLog && sampleLog.length) {
    console.log(`  sample rune log from seed 1000 (battle lasted ${sampleRoundsShown} rounds):`);
    sampleLog.forEach((l) => console.log(l));
  }
}

function main() {
  const FIGHTS = 500;

  runSet(
    'Sorcerer lvl 50 (no runes)  vs  Knight lvl 50 (no runes)',
    () => mkCombatant('Sorcerer', 'sorcerer', 50),
    () => mkCombatant('Knight', 'knight', 50),
    FIGHTS,
  );

  runSet(
    'Sorcerer lvl 50 + 4 SD + 6 HMM + 3 UH  vs  Knight lvl 50 + 3 UH',
    () => mkCombatant('Sorcerer', 'sorcerer', 50, { sd_rune: 4, hmm_rune: 6, uh_rune: 3 }),
    () => mkCombatant('Knight', 'knight', 50, { uh_rune: 3 }),
    FIGHTS,
  );

  runSet(
    'Druid lvl 50 + 6 HMM + 4 UH  vs  Paladin lvl 50 + 4 HMM + 3 UH',
    () => mkCombatant('Druid', 'druid', 50, { hmm_rune: 6, uh_rune: 4 }),
    () => mkCombatant('Paladin', 'paladin', 50, { hmm_rune: 4, uh_rune: 3 }),
    FIGHTS,
  );

  runSet(
    'Paladin lvl 30 + 3 HMM + 2 UH  vs  Knight lvl 30 + 2 UH',
    () => mkCombatant('Paladin', 'paladin', 30, { hmm_rune: 3, uh_rune: 2 }),
    () => mkCombatant('Knight', 'knight', 30, { uh_rune: 2 }),
    FIGHTS,
  );
}

main();
