import {
  simulateHunt,
  type HuntCharacterSnapshot,
  type HuntPlaceSnapshot,
} from '../src/lib/tibia/hunting-simulator';
import { RUNE_MAKING_SPELLS } from '../src/lib/tibia/runes';

console.log('=== Rune-making catalogue ===');
for (const s of RUNE_MAKING_SPELLS) {
  console.log(
    `${s.incantation.padEnd(18)} -> ${s.runeName.padEnd(24)} | ${s.manaCost} mana · ${s.blankRunes} blank -> ${s.runesProduced}x · lvl ${s.minLevel} ml ${s.minMagicLevel}`,
  );
}

const place: HuntPlaceSnapshot = {
  id: 'tarantula_caves',
  name: 'Tarantula Caves',
  recommendedMinLevel: 20,
  recommendedMaxLevel: 40,
  baseExpPerHour: 20000,
  dangerLevel: 3,
  monsters: [
    { id: 'tarantula', name: 'Tarantula', hp: 185, exp: 120, attack: 65, defense: 12, armor: 10, element: 'earth', speed: 100, weight: 8 },
    { id: 'giant_spider', name: 'Giant Spider', hp: 400, exp: 900, attack: 130, defense: 20, armor: 15, element: 'earth', speed: 100, weight: 2 },
  ],
  loot: {
    tarantula: [
      { itemId: 'tarantula_egg', chance: 0.05, min: 1, max: 1 },
    ],
    giant_spider: [
      { itemId: 'small_diamond', chance: 0.015, min: 1, max: 1 },
    ],
  },
};

function snap(vocation: 'knight' | 'sorcerer' | 'paladin' | 'druid', runes: HuntCharacterSnapshot['runes']): HuntCharacterSnapshot {
  const level = 30;
  return {
    id: 'c',
    name: 'Hero',
    vocation,
    level,
    experience: 0,
    skills: { fist: 10, sword: 65, axe: 10, club: 10, distance: 65, shielding: 50, magic: vocation === 'sorcerer' || vocation === 'druid' ? 22 : 8 },
    equipment:
      vocation === 'knight'
        ? { weaponAtk: 40, weaponType: 'sword', shieldDef: 25, armor: 18 }
        : vocation === 'paladin'
          ? { weaponAtk: 28, weaponType: 'distance', shieldDef: 0, armor: 14 }
          : { weaponAtk: 10, weaponType: 'wand', shieldDef: 8, armor: 10, wandMin: 13, wandMax: 25 },
    healthPotions: 50,
    manaPotions: 50,
    runes,
  };
}

function run(label: string, snapCh: HuntCharacterSnapshot, seed: number) {
  const res = simulateHunt({ character: snapCh, place, durationMinutes: 30, seed });
  console.log(`\n--- ${label} (30 min Tarantula Caves) ---`);
  console.log(`Kills ${res.monstersKilled} | dmg ${res.damageDealt} taken ${res.damageTaken} | HP ${res.finalHp} MP ${res.finalMp} | died=${res.died}`);
  console.log(
    `Pots used: small ${res.potionsConsumed.health} + strong ${res.potionsConsumed.strongHealth} / mana ${res.potionsConsumed.mana} · rem small ${res.potionsRemaining.health} strong ${res.potionsRemaining.strongHealth} / mana ${res.potionsRemaining.mana}`,
  );
  const rc = res.runesConsumed;
  console.log(`Runes used: ih=${rc.ih} uh=${rc.uh} hmm=${rc.hmm} sd=${rc.sd} gfb=${rc.gfb}`);
  const runeLines = res.log.filter((e) => /rune|Rune|Sudden Death|Heavy Magic|Great Fireball|Ultimate Healing|Intense Healing/.test(e.message)).slice(0, 6);
  console.log('Rune log samples:');
  for (const e of runeLines) console.log(`  [${String(e.t).padStart(4, '0')}s] ${e.message}`);
}

run(
  'Sorcerer, no runes (baseline)',
  snap('sorcerer', { ih: 0, uh: 0, hmm: 0, sd: 0, gfb: 0 }),
  111,
);
run(
  'Sorcerer with 20 HMM + 10 UH + 5 SD',
  snap('sorcerer', { ih: 0, uh: 10, hmm: 20, sd: 5, gfb: 0 }),
  111,
);
run(
  'Knight with 20 UH + 30 IH + 0 damage runes',
  snap('knight', { ih: 30, uh: 20, hmm: 0, sd: 0, gfb: 0 }),
  222,
);
run(
  'Paladin with 10 UH + 15 HMM',
  snap('paladin', { ih: 0, uh: 10, hmm: 15, sd: 0, gfb: 0 }),
  333,
);
