/**
 * Smoke demo: hunt death + 10% XP (no XP level floor) + skill penalty helpers.
 * Run: npx tsx scripts/hunt-death-penalty-sample.ts
 * Strict checks: npx tsx scripts/hunt-death-74-verification.ts
 */
import {
  simulateHunt,
  type HuntCharacterSnapshot,
  type HuntPlaceSnapshot,
} from '../src/lib/tibia/hunting-simulator';
import { applyHuntDeathSkillPenalty, computeExperienceAfterHuntDeath } from '../src/lib/tibia/hunt-death-penalty';
import { levelFromExp } from '../src/lib/tibia/vocations';

const deadlyPlace: HuntPlaceSnapshot = {
  id: 'orc_fortress',
  name: 'Orc Fortress',
  recommendedMinLevel: 30,
  recommendedMaxLevel: 60,
  baseExpPerHour: 32000,
  dangerLevel: 4,
  monsters: [
    {
      id: 'orc_berserker',
      name: 'Orc Berserker',
      hp: 210,
      exp: 195,
      attack: 70,
      defense: 15,
      armor: 12,
      element: 'physical',
      speed: 115,
      weight: 10,
    },
  ],
  loot: {},
};

const glassCannon: HuntCharacterSnapshot = {
  id: 'x',
  name: 'Death Tester',
  vocation: 'sorcerer',
  level: 12,
  experience: 120_000,
  skills: { fist: 10, sword: 10, axe: 10, club: 10, distance: 10, shielding: 10, magic: 20 },
  equipment: { weaponAtk: 0, weaponType: 'wand', shieldDef: 0, armor: 4, wandMin: 6, wandMax: 12 },
  healthPotions: 0,
  manaPotions: 0,
};

console.log('--- XP penalty (no min-level floor) ---');
const total = 120_000 + 5000;
const penXp = computeExperienceAfterHuntDeath(total);
console.log('totalXpAtDeath', total, '→ newExp', penXp.newExperience, 'lost', penXp.experienceLost);

const skills = { fist: 10, sword: 60, axe: 10, club: 10, distance: 10, shielding: 50, magic: 0 };
const skillTries = { fist: 100, sword: 50, axe: 0, club: 0, distance: 0, shielding: 0, magic: 0 };
const penSk = applyHuntDeathSkillPenalty('knight', skills, skillTries);
console.log('skill penalty changes:', penSk.changes);

console.log('\n--- simulate hunt until death ---');
const r = simulateHunt({
  character: glassCannon,
  place: deadlyPlace,
  durationMinutes: 120,
  seed: 42_424,
});

console.log({
  died: r.died,
  expGained: r.expGained,
  goldGained: r.goldGained,
  expLost: r.expLost,
  experienceAfterDeath: r.experienceAfterDeath,
  expectedLevel: r.experienceAfterDeath != null ? levelFromExp(r.experienceAfterDeath) : null,
  monstersKilled: r.monstersKilled,
  lootKeys: Object.keys(r.loot).length,
  skillTryKeys: Object.keys(r.skillTries).length,
});

if (!r.died) {
  console.log('Note: seed did not produce death — try another seed or weaker character.');
} else {
  const check = computeExperienceAfterHuntDeath(glassCannon.experience + 195);
  console.log(
    'sanity: if exactly one kill before death, 10% loss from',
    glassCannon.experience + 195,
    '→',
    check,
  );
}
