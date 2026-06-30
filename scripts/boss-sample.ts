import {
  simulateBossAttempt,
  type BossCharacterSnapshot,
  type BossSnapshot,
} from '../src/lib/tibia/boss-simulator';
import { maxHp, maxMana } from '../src/lib/tibia/vocations';

function snap(
  id: string,
  name: string,
  vocation: 'knight' | 'paladin' | 'sorcerer' | 'druid',
  level: number,
  sword = 45,
  distance = 45,
  magic = 30,
  shielding = 45,
): BossCharacterSnapshot {
  return {
    id,
    name,
    vocation,
    level,
    hpCurrent: maxHp(vocation, level),
    mpCurrent: maxMana(vocation, level),
    hpMax: maxHp(vocation, level),
    mpMax: maxMana(vocation, level),
    skills: { fist: 10, sword, axe: 10, club: 10, distance, shielding, magic },
    equipment:
      vocation === 'knight'
        ? { weaponAtk: 40, weaponType: 'sword', shieldDef: 24, armor: 16 }
        : vocation === 'paladin'
          ? { weaponAtk: 28, weaponType: 'distance', shieldDef: 0, armor: 12 }
          : { weaponAtk: 10, weaponType: 'wand', shieldDef: 8, armor: 8, wandMin: 13, wandMax: 25 },
  };
}

const boss: BossSnapshot = {
  id: 'horned_fox',
  name: 'The Horned Fox',
  attack: 320,
  defense: 40,
  armor: 8,
  element: 'physical',
  tier: 1,
};
const bossMaxHp = 80000;
const damageCap = Math.floor(bossMaxHp * 0.075); // 6000

interface Hero {
  snap: BossCharacterSnapshot;
  attempts: number;
}

const heroes: Hero[] = [
  { snap: snap('k', 'Olric',   'knight',   45, 60), attempts: 3 },
  { snap: snap('p', 'Elara',   'paladin',  40, 10, 58), attempts: 3 },
  { snap: snap('s', 'Zelos',   'sorcerer', 42, 10, 10, 40), attempts: 3 },
  { snap: snap('d', 'Liara',   'druid',    42, 10, 10, 42), attempts: 3 },
];

let remainingHp = bossMaxHp;
interface Totals { name: string; vocation: string; dmg: number; attempts: number; }
const totals = new Map<string, Totals>();

let seedCounter = 12345;
for (const hero of heroes) {
  for (let i = 0; i < hero.attempts && remainingHp > 0; i++) {
    const res = simulateBossAttempt({
      character: hero.snap,
      boss,
      seed: seedCounter++,
      damageCap,
    });
    const applied = Math.min(res.damageDealt, remainingHp);
    remainingHp -= applied;
    const cur = totals.get(hero.snap.id) ?? {
      name: hero.snap.name,
      vocation: hero.snap.vocation,
      dmg: 0,
      attempts: 0,
    };
    cur.dmg += applied;
    cur.attempts += 1;
    totals.set(hero.snap.id, cur);
  }
}

console.log('=== Horned Fox Raid ===');
console.log(`Boss HP: ${bossMaxHp} → ${remainingHp}`);
console.log(`Defeated: ${remainingHp === 0}`);
console.log('');
console.log('Contribution Leaderboard:');
const sorted = Array.from(totals.values()).sort((a, b) => b.dmg - a.dmg);
const totalDmg = sorted.reduce((s, r) => s + r.dmg, 0);
for (let i = 0; i < sorted.length; i++) {
  const r = sorted[i];
  const share = ((r.dmg / totalDmg) * 100).toFixed(1);
  console.log(
    `  #${i + 1} ${r.name.padEnd(8)} ${r.vocation.padEnd(9)} ${String(r.dmg).padStart(6)} dmg · ${r.attempts} atm · ${share}%`,
  );
}
