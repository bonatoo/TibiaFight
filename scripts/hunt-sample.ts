/**
 * Hunt smoke tests demonstrating potion consumption.
 * Run with: npx tsx scripts/hunt-sample.ts
 */
import {
  simulateHunt,
  type HuntPlaceSnapshot,
  type HuntCharacterSnapshot,
} from '../src/lib/tibia/hunting-simulator';

const rotworm: HuntPlaceSnapshot = {
  id: 'rotworm_caves',
  name: 'Rotworm Caves',
  recommendedMinLevel: 8,
  recommendedMaxLevel: 30,
  baseExpPerHour: 15000,
  dangerLevel: 1,
  monsters: [
    { id: 'rotworm',  name: 'Rotworm',  hp: 65, exp: 40, attack: 25, defense: 4, armor: 3, element: 'physical', speed: 95,  weight: 7 },
    { id: 'cave_rat', name: 'Cave Rat', hp: 25, exp: 12, attack: 10, defense: 2, armor: 0, element: 'physical', speed: 110, weight: 3 },
  ],
  loot: {
    rotworm: [
      { itemId: 'meat', chance: 0.07, min: 1, max: 1 },
    ],
    cave_rat: [{ itemId: 'meat', chance: 0.04, min: 1, max: 1 }],
  },
};

const orcFortress: HuntPlaceSnapshot = {
  id: 'orc_fortress',
  name: 'Orc Fortress',
  recommendedMinLevel: 30,
  recommendedMaxLevel: 60,
  baseExpPerHour: 32000,
  dangerLevel: 3,
  monsters: [
    { id: 'orc_warrior',   name: 'Orc Warrior',   hp: 125, exp: 50,  attack: 40, defense: 10, armor: 8,  element: 'physical', speed: 110, weight: 5 },
    { id: 'orc_berserker', name: 'Orc Berserker', hp: 210, exp: 195, attack: 70, defense: 15, armor: 12, element: 'physical', speed: 115, weight: 3 },
    { id: 'orc',           name: 'Orc',           hp: 25,  exp: 25,  attack: 22, defense: 4,  armor: 3,  element: 'physical', speed: 110, weight: 4 },
  ],
  loot: {},
};

const tarantula: HuntPlaceSnapshot = {
  id: 'tarantula',
  name: 'Tarantula Caves',
  recommendedMinLevel: 20,
  recommendedMaxLevel: 40,
  baseExpPerHour: 26000,
  dangerLevel: 2,
  monsters: [
    { id: 'tarantula', name: 'Tarantula', hp: 120, exp: 80, attack: 45, defense: 15, armor: 10, element: 'physical', speed: 110, weight: 6 },
    { id: 'spider',    name: 'Spider',    hp: 20,  exp: 12, attack: 15, defense: 2,  armor: 0,  element: 'physical', speed: 100, weight: 3 },
  ],
  loot: {},
};

function run(label: string, char: HuntCharacterSnapshot, place: HuntPlaceSnapshot, minutes: number, seed: number) {
  const r = simulateHunt({ character: char, place, durationMinutes: minutes, seed });
  const expPerHour = Math.floor((r.expGained * 3600) / Math.max(1, r.totalSeconds));
  const goldPerHour = Math.floor((r.goldGained * 3600) / Math.max(1, r.totalSeconds));
  console.log(`\n=== ${label} ===`);
  console.log({
    expGained: r.expGained,
    expPerHour,
    goldGained: r.goldGained,
    goldPerHour,
    kills: r.monstersKilled,
    dmgDealt: r.damageDealt,
    dmgTaken: r.damageTaken,
    finalHp: r.finalHp,
    finalMp: r.finalMp,
    died: r.died,
    potionsConsumed: r.potionsConsumed,
    potionsRemaining: r.potionsRemaining,
  });
  const potionLogs = r.log.filter((e) => e.kind === 'potion').slice(0, 6);
  if (potionLogs.length > 0) {
    console.log('--- sample potion events ---');
    for (const e of potionLogs) {
      console.log(`[${String(e.t).padStart(4, '0')}s] ${e.message}`);
    }
  }
}

const knight25: HuntCharacterSnapshot = {
  id: 'k',
  name: 'Sir Test',
  vocation: 'knight',
  level: 25,
  experience: 75000,
  skills: { fist: 10, sword: 60, axe: 10, club: 10, distance: 10, shielding: 50, magic: 0 },
  equipment: { weaponAtk: 23, weaponType: 'axe', shieldDef: 24, armor: 28 },
  healthPotions: 50,
  manaPotions: 0,
};

const sorcerer25: HuntCharacterSnapshot = {
  id: 's',
  name: 'Sage Test',
  vocation: 'sorcerer',
  level: 25,
  experience: 75000,
  skills: { fist: 10, sword: 10, axe: 10, club: 10, distance: 10, shielding: 12, magic: 32 },
  equipment: { weaponAtk: 0, weaponType: 'wand', shieldDef: 0, armor: 8, wandMin: 8, wandMax: 18 },
  healthPotions: 30,
  manaPotions: 60,
};

run('Lvl 25 Knight — 30 min Rotworm (carries 50 HP pots)', knight25, rotworm, 30, 12345);
run('Lvl 25 Knight — 30 min Orc Fortress (over-danger, 50 HP pots)', knight25, orcFortress, 30, 777);
run('Lvl 25 Sorcerer — 30 min Tarantula Caves (30 HP + 60 MP pots)', sorcerer25, tarantula, 30, 404);
